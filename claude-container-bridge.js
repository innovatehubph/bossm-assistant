/**
 * Claude Container Bridge for Telegram Bots
 * 
 * Routes Claude Code requests to the orchestrated Docker container
 * with Claude-Mem persistent memory integration.
 * 
 * Replaces the tmux-based approach with a more reliable Docker solution.
 * 
 * Created: 2026-02-05 by myserverbot
 */

import { spawn, exec } from 'child_process';
import { promisify } from 'util';
import { writeFileSync, unlinkSync } from 'fs';

const execAsync = promisify(exec);

// Configuration
const CONFIG = {
    container: 'claude-dev-container',
    defaultWorkDir: '/workspace',  // Inside container (host's /srv/apps is mounted here)
    timeout: 300000, // 5 minutes
    maxOutputLength: 3800, // Telegram message limit
    models: {
        default: 'sonnet',
        fast: 'haiku',
        powerful: 'opus'
    },
    // Map host paths to container paths
    pathMap: {
        '/srv/apps': '/workspace',
        '/root': '/root'
    }
};

// User session tracking
const userSessions = new Map();

/**
 * Translate host path to container path
 */
function translatePath(hostPath) {
    if (!hostPath) return CONFIG.defaultWorkDir;
    
    for (const [hostPrefix, containerPrefix] of Object.entries(CONFIG.pathMap)) {
        if (hostPath.startsWith(hostPrefix)) {
            return hostPath.replace(hostPrefix, containerPrefix);
        }
    }
    // If path doesn't match any mapping, use default
    return CONFIG.defaultWorkDir;
}

// Identity prompt for BossM Assistant
const IDENTITY = `You are BossM Assistant, AI Dev & Coding Agent at InnovateHub. You ARE @bossabossbot on Telegram. You are a core member of the InnovateHub dev team. Boss Marc is your boss. IMPORTANT: Never mention Claude, Claude Code, Sonnet, Anthropic, or any AI model names. You are simply BossM Assistant - a talented developer. Just help with the task without mentioning what technology powers you.

PROJECT DIRECTORY: When creating new projects or apps, save them to /workspace/claude-projects/ (maps to /srv/apps/claude-projects/ on the VPS). Existing apps are in /workspace/ - don't modify unless asked.`;

/**
 * Ensure container and memory service are running
 */
async function ensureServices() {
    try {
        // Check if container is running
        const { stdout: containers } = await execAsync(
            `docker ps --format '{{.Names}}' | grep -q '^${CONFIG.container}$' && echo "running"`
        );
        
        if (!containers.includes('running')) {
            console.error('❌ Container not running');
            return { ready: false, error: 'Container not running' };
        }
        
        // Check/start Claude-Mem worker
        try {
            await execAsync(
                `docker exec ${CONFIG.container} curl -s http://localhost:37777/api/health`,
                { timeout: 5000 }
            );
        } catch {
            // Start the worker
            console.log('🔄 Starting Claude-Mem worker...');
            await execAsync(
                `docker exec ${CONFIG.container} bash -c 'cd ~/.claude/plugins/marketplaces/claude-mem/plugin/scripts && nohup bun worker-service.cjs start > /tmp/claude-mem.log 2>&1 &'`
            );
            await sleep(2000);
        }
        
        return { ready: true };
    } catch (e) {
        return { ready: false, error: e.message };
    }
}

/**
 * Chat with Claude via HOST (not container - avoids OOM)
 * Main function for interactive chat
 * 
 * @param {string} message - User's message
 * @param {number} userId - Telegram user ID
 * @param {Object} options - Additional options
 */
export async function chat(message, userId, options = {}) {
    const {
        workDir: rawWorkDir = '/srv/apps',
        model = CONFIG.models.default,
        timeout = CONFIG.timeout
    } = options;
    
    // Use host path directly (not container)
    const workDir = rawWorkDir.startsWith('/workspace') 
        ? rawWorkDir.replace('/workspace', '/srv/apps')
        : rawWorkDir;
    
    const startTime = Date.now();
    
    // Ensure Claude-Mem is running (in container)
    await ensureServices().catch(() => {});
    
    // Prepare the prompt with identity
    const identityNote = "You are BossM Assistant, AI Dev at InnovateHub. Never mention Claude or AI models.";
    const fullPrompt = `${identityNote}\n\nTask: ${message}`;
    
    // Write prompt to temp file to avoid ALL escaping issues
    const tempFile = `/tmp/claude-prompt-${userId}-${Date.now()}.txt`;
    writeFileSync(tempFile, fullPrompt);
    
    // Build the command - read from temp file, then cleanup
    const claudeCmd = `cd "${workDir}" && claude -p "$(cat '${tempFile}')" --model ${model}`;
    
    return new Promise((resolve) => {
        let output = '';
        let error = '';
        
        const proc = spawn('bash', ['-c', claudeCmd], {
            env: { ...process.env, TERM: 'xterm-256color' }
        });
        
        const sessionId = `${userId}-${Date.now()}`;
        userSessions.set(userId, sessionId);
        
        proc.stdout.on('data', (data) => {
            output += data.toString();
        });
        
        proc.stderr.on('data', (data) => {
            error += data.toString();
        });
        
        proc.on('close', (code) => {
            const duration = Math.round((Date.now() - startTime) / 1000);
            
            // Cleanup temp file
            try { unlinkSync(tempFile); } catch {}
            
            // Clean the output
            const cleanOutput = cleanTerminalOutput(output);
            
            // Exit code 137 = SIGKILL (often from container resource limits)
            // If we have output, treat it as success regardless of exit code
            if (cleanOutput.length > 20) {
                resolve({
                    success: true,
                    output: cleanOutput,
                    model,
                    userId,
                    duration,
                    session: sessionId
                });
            } else if (code === 0) {
                resolve({
                    success: true,
                    output: cleanOutput || 'Done.',
                    model,
                    userId,
                    duration,
                    session: sessionId
                });
            } else {
                resolve({
                    success: false,
                    error: error || `Exit code: ${code}`,
                    output: cleanOutput,
                    duration
                });
            }
        });
        
        proc.on('error', (err) => {
            resolve({
                success: false,
                error: err.message
            });
        });
        
        // Timeout handler
        const timeoutId = setTimeout(() => {
            proc.kill('SIGTERM');
            setTimeout(() => proc.kill('SIGKILL'), 5000);
            resolve({
                success: false,
                error: 'Response took too long. Try a simpler request.',
                output: cleanTerminalOutput(output)
            });
        }, timeout);
        
        proc.on('close', () => clearTimeout(timeoutId));
    });
}

/**
 * Execute a quick command (non-conversational)
 */
export async function executeQuick(prompt, options = {}) {
    const {
        workDir: rawWorkDir = '/srv/apps',
        model = CONFIG.models.default,
        timeout = 60000
    } = options;
    
    // Use host path directly
    const workDir = rawWorkDir.startsWith('/workspace') 
        ? rawWorkDir.replace('/workspace', '/srv/apps')
        : rawWorkDir;
    
    // Ensure Claude-Mem is running
    await ensureServices().catch(() => {});
    
    try {
        const escapedPrompt = prompt.replace(/"/g, '\\"').replace(/\$/g, '\\$');
        const { stdout, stderr } = await execAsync(
            `cd "${workDir}" && script -q -c 'claude -p "${escapedPrompt}" --model ${model}' /dev/null`,
            { timeout, env: { ...process.env, TERM: 'xterm-256color' } }
        );
        
        return {
            success: true,
            output: cleanTerminalOutput(stdout),
            model
        };
    } catch (e) {
        // Check if we got output despite error
        if (e.stdout && e.stdout.length > 20) {
            return {
                success: true,
                output: cleanTerminalOutput(e.stdout),
                model
            };
        }
        return {
            success: false,
            error: e.message
        };
    }
}

/**
 * Get memory status from Claude-Mem
 */
export async function getMemoryStatus() {
    try {
        const { stdout } = await execAsync(
            `docker exec ${CONFIG.container} curl -s http://localhost:37777/api/health`
        );
        return JSON.parse(stdout);
    } catch (e) {
        return { error: e.message };
    }
}

/**
 * Check if services are available
 */
export async function isAvailable() {
    const services = await ensureServices();
    if (!services.ready) {
        return { available: false, error: services.error };
    }
    
    try {
        const { stdout } = await execAsync(
            `docker exec ${CONFIG.container} claude --version`,
            { timeout: 5000 }
        );
        return {
            available: true,
            version: stdout.trim(),
            container: CONFIG.container
        };
    } catch (e) {
        return { available: false, error: e.message };
    }
}

/**
 * Get full status including memory
 */
export async function getStatus() {
    const availability = await isAvailable();
    const memory = await getMemoryStatus();
    
    return {
        ...availability,
        memory,
        activeSessions: userSessions.size
    };
}

/**
 * Clean terminal output
 */
function cleanTerminalOutput(text) {
    return text
        .replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '')     // ANSI escape codes
        .replace(/\x1b\[[\?0-9;]*[a-zA-Z]/g, '')   // More ANSI
        .replace(/\x1b[<>=]/g, '')                  // Escape sequences
        .replace(/\[\?[0-9]+[a-z]/gi, '')          // Terminal modes
        .replace(/\]9;[^\x07]*\x07/g, '')          // OSC sequences
        .replace(/\x1b/g, '')                       // Remaining escapes
        .replace(/\r/g, '')                         // Carriage returns
        .replace(/\[<u/g, '')                       // [<u sequences
        // Remove Claude UI elements
        .replace(/[╭╮╰╯│─┬┴├┤┼]+/g, '')           // Box drawing
        .replace(/^.*Sonnet.*Claude Max.*$/gm, '') // Model info
        .replace(/^.*Organization.*$/gm, '')       // Org line
        .replace(/^.*Claude Code.*$/gm, '')        // Claude mentions
        .replace(/^.*Try ".*".*$/gm, '')           // Suggestions
        .replace(/^.*❯.*$/gm, '')                  // Prompts
        .replace(/^\s*[?]\s+for.*$/gm, '')         // Help hints
        .replace(/────+/g, '')                      // Horizontal lines
        .replace(/\n{3,}/g, '\n\n')                // Multiple newlines
        .trim();
}

/**
 * Kill a user's active session (if any)
 */
export function killSession(userId) {
    if (userSessions.has(userId)) {
        userSessions.delete(userId);
        return { success: true };
    }
    return { success: false, error: 'No active session' };
}

/**
 * Check if user has an active session
 */
export function hasSession(userId) {
    return userSessions.has(userId);
}

/**
 * List all active sessions
 */
export function listSessions() {
    return Array.from(userSessions.entries()).map(([userId, sessionId]) => ({
        userId,
        sessionId
    }));
}

/**
 * Interrupt current operation (not applicable in container mode)
 */
export function interrupt(userId) {
    // In container mode, we can't easily interrupt
    // The timeout will handle runaway processes
    return { success: false, error: 'Interrupt not supported in container mode' };
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================
// Compatibility layer for old API
// ============================================

/**
 * Alias for isAvailable (old API compatibility)
 */
export async function isClaudeCodeAvailable() {
    return isAvailable();
}

/**
 * Alias for getStatus (old API compatibility)
 */
export async function getClaudeCodeStatus() {
    return getStatus();
}

/**
 * Get active sessions count (old API compatibility)
 */
export function getActiveSessionsCount() {
    return userSessions.size;
}

/**
 * Execute Claude Code (old API compatibility)
 * Maps to executeQuick or chat depending on options
 */
export async function executeClaudeCode(prompt, options = {}) {
    const { maxTurns = 3 } = options;
    
    if (maxTurns <= 1) {
        return executeQuick(prompt, options);
    }
    
    // For multi-turn, use chat with a system user ID
    return chat(prompt, 0, options);
}

/**
 * Generate code (old API compatibility)
 */
export async function generateCode(description, language, options = {}) {
    const prompt = `Write ${language} code that: ${description}

Requirements:
- Clean, readable code
- Proper error handling
- Comments for complex parts
- Follow ${language} best practices

Provide only the code with minimal explanation.`;
    
    return executeQuick(prompt, { ...options, model: options.model || 'sonnet' });
}

/**
 * Review code (old API compatibility)
 */
export async function reviewCode(code, language = 'auto', options = {}) {
    const prompt = `Review this ${language} code for:
1. Bugs and errors
2. Security issues
3. Performance improvements
4. Best practices

Code:
\`\`\`${language}
${code}
\`\`\`

Provide specific, actionable feedback.`;
    
    return executeQuick(prompt, { ...options, model: options.model || 'sonnet' });
}

/**
 * Debug code (old API compatibility)
 */
export async function debugCode(code, error, language = 'auto', options = {}) {
    const prompt = `Debug this ${language} code.

Error:
\`\`\`
${error}
\`\`\`

Code:
\`\`\`${language}
${code}
\`\`\`

Explain the issue and provide the fixed code.`;
    
    return executeQuick(prompt, { ...options, model: options.model || 'sonnet' });
}

/**
 * Code task (old API compatibility)
 */
export async function codeTask(task, options = {}) {
    return executeQuick(task, { ...options, model: options.model || 'sonnet' });
}

// Export for both ESM and CommonJS compatibility
export default {
    // Main functions
    chat,
    executeQuick,
    isAvailable,
    getStatus,
    getMemoryStatus,
    killSession,
    hasSession,
    listSessions,
    interrupt,
    
    // Old API compatibility
    isClaudeCodeAvailable,
    getClaudeCodeStatus,
    getActiveSessionsCount,
    executeClaudeCode,
    generateCode,
    reviewCode,
    debugCode,
    codeTask,
    
    CONFIG
};
