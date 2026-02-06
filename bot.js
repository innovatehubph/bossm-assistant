import fetch from 'node-fetch';

// OpenRouter Configuration
const OPENROUTER_KEY = "process.env.OPENROUTER_API_KEY";
const OPENROUTER_MODEL = "google/gemini-3-flash-preview";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// Helper function to call OpenRouter
async function callOpenRouterAI(prompt, systemPrompt = "You are a helpful AI assistant") {
    try {
        const response = await fetch(OPENROUTER_URL, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${OPENROUTER_KEY}`,
                "Content-Type": "application/json",
                "HTTP-Referer": "https://telegram.bot"
            },
            body: JSON.stringify({
                model: OPENROUTER_MODEL,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: prompt }
                ],
                temperature: 0.7,
                max_tokens: 2048
            })
        });
        
        const data = await response.json();
        return data.choices[0].message.content;
    } catch (error) {
        console.error("OpenRouter error:", error);
        return "Sorry, I encountered an error. Please try again.";
    }
}

/**
 * BossM Assistant - AI Coding Assistant Telegram Bot
 * Professional Interactive Menu System with Inline Keyboards
 *
 * Brotherhood Member: Claude Code
 * Authority: Boss Marc (@Bossmarc747)
 * Created: 2026-01-29
 * Updated: 2026-01-29 - Added interactive menus
 */

import { Telegraf, Markup } from 'telegraf';
import axios from 'axios';
import vault from 'node-vault';
import { exec } from 'child_process';
import { promisify } from 'util';
import http from 'http';

// Claude Code CLI Bridge (uses OAuth subscription - no API costs!)
import ClaudeBridge from './claude-container-bridge.js';

const HEALTH_PORT = 11437;

const execAsync = promisify(exec);

// Configuration
const CONFIG = {
    vault: {
        endpoint: process.env.VAULT_ADDR || 'http://127.0.0.1:8200',
        token: process.env.VAULT_TOKEN || 'process.env.VAULT_TOKEN'
    },
    claude: {
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: process.env.OPENROUTER_API_KEY || 'process.env.OPENROUTER_API_KEY',
        model: process.env.CLAUDE_MODEL || 'anthropic/claude-sonnet-4',
        fallbackModel: 'anthropic/claude-haiku'
    },
    // Keep ollama config for compatibility
    ollama: {
        endpoint: process.env.OLLAMA_URL || 'https://openrouter.ai',
        model: process.env.OLLAMA_MODEL || 'qwen2.5:14b',
        fallbackModel: 'qwen2.5:7b'
    },
    bot: {
        name: 'BossM Assistant',
        username: '@bossabossbot',
        authorizedUsers: [1104423387]
    }
};

// System prompts for different modes
const PROMPTS = {
    default: `You are BossM Assistant, an AI coding assistant powered by Claude. You help Boss Marc with coding, VPS management, and technical tasks. Be concise, use code blocks with language tags. Provide practical, actionable responses. You can speak Tagalog if the user speaks Tagalog.`,

    generate: `You are BossM Assistant. Generate clean, well-documented code based on the user's requirements. Include comments and follow best practices. Use appropriate language unless specified.`,

    explain: `You are BossM Assistant. Explain the provided code clearly and thoroughly. Break down the logic, explain key concepts, and describe what each part does. Use simple language.`,

    fix: `You are BossM Assistant. Debug and fix the provided code. Identify the issue, explain what was wrong, and provide the corrected code. Show before/after if helpful.`,

    review: `You are BossM Assistant. Review the code for: bugs, security issues, performance problems, code style, best practices. Provide specific, actionable feedback with examples.`,

    optimize: `You are BossM Assistant. Optimize the provided code for better performance, readability, and efficiency. Explain your optimizations and show the improved version.`,

    convert: `You are BossM Assistant. Convert the provided content between formats as requested. Ensure accuracy and proper formatting.`,

    docs: `You are BossM Assistant. Generate comprehensive documentation for the provided code. Include: description, parameters, return values, examples, and usage notes.`,

    tests: `You are BossM Assistant. Generate unit tests for the provided code. Cover edge cases, use appropriate testing framework, and include assertions with clear descriptions.`
};

// Keyboard Menus
const MENUS = {
    main: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('💻 Code Help', 'menu:code'),
            Markup.button.callback('🛠 Tools', 'menu:tools')
        ],
        [
            Markup.button.callback('🤝 Brotherhood', 'menu:brotherhood'),
            Markup.button.callback('📊 Status', 'action:status')
        ],
        [
            Markup.button.callback('⚙️ Settings', 'menu:settings'),
            Markup.button.callback('❓ Help', 'action:help')
        ]
    ]),

    // Brotherhood Watchdog Menu
    brotherhood: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('📊 All Status', 'bh:status'),
            Markup.button.callback('🔧 Fix All', 'bh:fixall')
        ],
        [
            Markup.button.callback('🤖 AI Agents', 'menu:bh_agents'),
            Markup.button.callback('🔌 Services', 'menu:bh_services')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:main'),
            Markup.button.callback('🏠 Home', 'action:home')
        ]
    ]),

    // Brotherhood - AI Agents
    bh_agents: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('🦞 Clawdbot', 'bh:fix:clawdbot'),
            Markup.button.callback('🛡️ Bantay Bot', 'bh:fix:bantay-bot')
        ],
        [
            Markup.button.callback('👴 Pareng Boyong', 'bh:fix:pareng-boyong'),
            Markup.button.callback('🧠 Ollama', 'bh:fix:ollama')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:brotherhood')
        ]
    ]),

    // Brotherhood - Services
    bh_services: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('💎 Silvera', 'bh:fix:silvera'),
            Markup.button.callback('🔐 Vault', 'bh:fix:vault')
        ],
        [
            Markup.button.callback('🔗 n8n', 'bh:fix:n8n'),
            Markup.button.callback('📡 Bantay API', 'bh:fix:bantay-api')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:brotherhood')
        ]
    ]),

    code: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('✨ Generate', 'code:generate'),
            Markup.button.callback('📖 Explain', 'code:explain')
        ],
        [
            Markup.button.callback('🔧 Fix/Debug', 'code:fix'),
            Markup.button.callback('👀 Review', 'code:review')
        ],
        [
            Markup.button.callback('⚡ Optimize', 'code:optimize')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:main'),
            Markup.button.callback('🏠 Home', 'action:home')
        ]
    ]),

    tools: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('🔄 Convert Format', 'tool:convert'),
            Markup.button.callback('📝 Generate Docs', 'tool:docs')
        ],
        [
            Markup.button.callback('🧪 Create Tests', 'tool:tests'),
            Markup.button.callback('📋 Snippets', 'tool:snippets')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:main'),
            Markup.button.callback('🏠 Home', 'action:home')
        ]
    ]),

    settings: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('🗑 Clear History', 'setting:clear'),
            Markup.button.callback('🔄 Reset Session', 'setting:reset')
        ],
        [
            Markup.button.callback('📊 Session Info', 'setting:info'),
            Markup.button.callback('🤖 Model Info', 'setting:model')
        ],
        [
            Markup.button.callback('🛡️ Admin Panel', 'menu:admin')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:main'),
            Markup.button.callback('🏠 Home', 'action:home')
        ]
    ]),

    admin: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('🔧 Fix Myserverbot', 'admin:fix_myserverbot'),
            Markup.button.callback('🤝 Brotherhood Status', 'admin:brotherhood')
        ],
        [
            Markup.button.callback('🔄 Restart Bantay', 'admin:restart_bantay'),
            Markup.button.callback('📊 System Health', 'admin:health')
        ],
        [
            Markup.button.callback('🚨 Emergency Restart', 'admin:emergency')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:settings'),
            Markup.button.callback('🏠 Home', 'action:home')
        ]
    ]),

    confirmAdmin: (action, label) => Markup.inlineKeyboard([
        [
            Markup.button.callback(`✅ Yes, ${label}`, `confirm_admin:${action}`),
            Markup.button.callback('❌ Cancel', 'menu:admin')
        ]
    ]),

    snippets: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('🐍 Python', 'snippet:python'),
            Markup.button.callback('🟨 JavaScript', 'snippet:javascript')
        ],
        [
            Markup.button.callback('🦀 Rust', 'snippet:rust'),
            Markup.button.callback('🐹 Go', 'snippet:go')
        ],
        [
            Markup.button.callback('📘 TypeScript', 'snippet:typescript'),
            Markup.button.callback('☕ Java', 'snippet:java')
        ],
        [
            Markup.button.callback('◀️ Back', 'menu:tools'),
            Markup.button.callback('🏠 Home', 'action:home')
        ]
    ]),

    confirm: (action) => Markup.inlineKeyboard([
        [
            Markup.button.callback('✅ Yes', `confirm:${action}`),
            Markup.button.callback('❌ No', 'menu:main')
        ]
    ]),

    afterResponse: () => Markup.inlineKeyboard([
        [
            Markup.button.callback('🔄 Follow-up', 'action:followup'),
            Markup.button.callback('✨ New Query', 'action:new')
        ],
        [
            Markup.button.callback('📋 Menu', 'menu:main')
        ]
    ])
};

// Messages
const MESSAGES = {
    welcome: (name) => `
🤖 *BossM Assistant*

Welcome, ${name}! I'm your AI coding assistant powered by Bantay.

*Quick Actions:*
• Send code or questions directly
• Use the menu below for guided assistance
• Commands: /menu, /help, /status

What would you like to do?`,

    mainMenu: `
📋 *Main Menu*

Choose a category:`,

    codeMenu: `
💻 *Code Help*

What do you need help with?

• *Generate* - Create new code
• *Explain* - Understand existing code
• *Fix/Debug* - Find and fix issues
• *Review* - Get code feedback
• *Optimize* - Improve performance`,

    toolsMenu: `
🛠 *Developer Tools*

Choose a tool:

• *Convert* - Transform between formats
• *Docs* - Generate documentation
• *Tests* - Create unit tests
• *Snippets* - Quick code templates`,

    settingsMenu: `
⚙️ *Settings*

Manage your session:`,

    adminMenu: `
🛡️ *Admin Panel*

_Brotherhood Control Center_

• *Fix Myserverbot* - Restart Clawdbot gateway
• *Brotherhood Status* - Check all members
• *Restart Bantay* - Restart AI backend
• *System Health* - Security & resources
• *Emergency Restart* - Full system restart

⚠️ _Admin actions are logged_`,

    unauthorized: `
🚫 *Access Denied*

This feature is restricted to Boss Marc only.

Your attempt has been logged.`,

    snippetsMenu: `
📋 *Code Snippets*

Choose a language for starter templates:`,

    awaitingInput: (mode) => {
        const modeNames = {
            generate: '✨ Generate Code',
            explain: '📖 Explain Code',
            fix: '🔧 Fix/Debug',
            review: '👀 Code Review',
            optimize: '⚡ Optimize',
            convert: '🔄 Convert Format',
            docs: '📝 Generate Docs',
            tests: '🧪 Create Tests'
        };
        return `
*${modeNames[mode] || mode}*

Send me your code or describe what you need.

_Tip: Use \`\`\`language for code blocks_

Send /cancel to go back to menu.`;
    },

    help: `
❓ *Help & Commands*

*Direct Usage:*
Just send any coding question or paste code!

*Commands:*
/menu - Open main menu
/code - Quick code generation
/explain - Explain code
/fix - Fix/debug code
/review - Code review
/status - System status
/clear - Clear history
/cancel - Cancel current action

*Tips:*
• Use \`\`\`python for code blocks
• Be specific about language/framework
• Include error messages when debugging`
};

class BossMAssistant {
    constructor() {
        this.bot = null;
        this.vaultClient = null;
        this.userSessions = new Map();
        this.userModes = new Map(); // Track what mode user is in
    }

    async initialize() {
        this.vaultClient = vault({
            endpoint: CONFIG.vault.endpoint,
            token: CONFIG.vault.token
        });

        let botToken;
        try {
            const secret = await this.vaultClient.read('brotherhood/data/bossm-assistant');
            botToken = secret.data.data.telegram_token;
            console.log('[BossM] Retrieved bot token from Vault');
        } catch (err) {
            console.error('[BossM] Vault error:', err.message);
            botToken = process.env.TELEGRAM_BOT_TOKEN;
        }

        if (!botToken) throw new Error('No bot token available');

        this.bot = new Telegraf(botToken);
        this.setupHandlers();
        this.setupCallbacks();

        console.log(`[BossM] ${CONFIG.bot.name} initialized with interactive menus`);
    }

    setupHandlers() {
        // Start command - show welcome with menu
        this.bot.start((ctx) => {
            const userName = ctx.from.first_name || 'Boss';
            this.userSessions.set(ctx.from.id, []);
            this.userModes.delete(ctx.from.id);

            ctx.replyWithMarkdown(MESSAGES.welcome(userName), MENUS.main());
            console.log(`[BossM] Session started: ${userName} (${ctx.from.id})`);
        });

        // Menu command
        this.bot.command('menu', (ctx) => {
            this.userModes.delete(ctx.from.id);
            ctx.replyWithMarkdown(MESSAGES.mainMenu, MENUS.main());
        });

        // Help command
        this.bot.help((ctx) => {
            ctx.replyWithMarkdown(MESSAGES.help, MENUS.main());
        });

        // Cancel command
        this.bot.command('cancel', (ctx) => {
            this.userModes.delete(ctx.from.id);
            ctx.replyWithMarkdown('Action cancelled.\n\n' + MESSAGES.mainMenu, MENUS.main());
        });

        // Status command
        this.bot.command('status', async (ctx) => {
            await this.showStatus(ctx);
        });

        // Clear command
        this.bot.command('clear', (ctx) => {
            this.userSessions.set(ctx.from.id, []);
            ctx.reply('✅ Conversation history cleared!', MENUS.main());
        });

        // Quick commands
        this.bot.command('code', (ctx) => {
            const prompt = ctx.message.text.replace(/^\/code\s*/, '').trim();
            if (prompt) {
                this.handleQuery(ctx, prompt, 'generate');
            } else {
                this.userModes.set(ctx.from.id, 'generate');
                ctx.replyWithMarkdown(MESSAGES.awaitingInput('generate'));
            }
        });

        this.bot.command('explain', (ctx) => {
            const code = ctx.message.text.replace(/^\/explain\s*/, '').trim();
            if (code) {
                this.handleQuery(ctx, code, 'explain');
            } else {
                this.userModes.set(ctx.from.id, 'explain');
                ctx.replyWithMarkdown(MESSAGES.awaitingInput('explain'));
            }
        });

        this.bot.command('fix', (ctx) => {
            const code = ctx.message.text.replace(/^\/fix\s*/, '').trim();
            if (code) {
                this.handleQuery(ctx, code, 'fix');
            } else {
                this.userModes.set(ctx.from.id, 'fix');
                ctx.replyWithMarkdown(MESSAGES.awaitingInput('fix'));
            }
        });

        this.bot.command('review', (ctx) => {
            const code = ctx.message.text.replace(/^\/review\s*/, '').trim();
            if (code) {
                this.handleQuery(ctx, code, 'review');
            } else {
                this.userModes.set(ctx.from.id, 'review');
                ctx.replyWithMarkdown(MESSAGES.awaitingInput('review'));
            }
        });

        // Handle text messages
        this.bot.on('text', async (ctx) => {
            const message = ctx.message.text;
            if (message.startsWith('/')) return;

            const mode = this.userModes.get(ctx.from.id) || 'default';
            await this.handleQuery(ctx, message, mode);
        });

        // Error handler
        this.bot.catch((err, ctx) => {
            console.error('[BossM] Error:', err);
            ctx.reply('❌ An error occurred. Please try again.', MENUS.main());
        });
    }

    setupCallbacks() {
        // Menu navigation
        this.bot.action('menu:main', (ctx) => {
            this.userModes.delete(ctx.from.id);
            ctx.editMessageText(MESSAGES.mainMenu, { parse_mode: 'Markdown', ...MENUS.main() });
            ctx.answerCbQuery();
        });

        this.bot.action('menu:code', (ctx) => {
            ctx.editMessageText(MESSAGES.codeMenu, { parse_mode: 'Markdown', ...MENUS.code() });
            ctx.answerCbQuery();
        });

        this.bot.action('menu:tools', (ctx) => {
            ctx.editMessageText(MESSAGES.toolsMenu, { parse_mode: 'Markdown', ...MENUS.tools() });
            ctx.answerCbQuery();
        });

        this.bot.action('menu:settings', (ctx) => {
            ctx.editMessageText(MESSAGES.settingsMenu, { parse_mode: 'Markdown', ...MENUS.settings() });
            ctx.answerCbQuery();
        });

        // Code actions
        this.bot.action('code:generate', (ctx) => {
            this.userModes.set(ctx.from.id, 'generate');
            ctx.editMessageText(MESSAGES.awaitingInput('generate'), { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Ready for code generation');
        });

        this.bot.action('code:explain', (ctx) => {
            this.userModes.set(ctx.from.id, 'explain');
            ctx.editMessageText(MESSAGES.awaitingInput('explain'), { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Send code to explain');
        });

        this.bot.action('code:fix', (ctx) => {
            this.userModes.set(ctx.from.id, 'fix');
            ctx.editMessageText(MESSAGES.awaitingInput('fix'), { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Send code to debug');
        });

        this.bot.action('code:review', (ctx) => {
            this.userModes.set(ctx.from.id, 'review');
            ctx.editMessageText(MESSAGES.awaitingInput('review'), { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Send code for review');
        });

        this.bot.action('code:optimize', (ctx) => {
            this.userModes.set(ctx.from.id, 'optimize');
            ctx.editMessageText(MESSAGES.awaitingInput('optimize'), { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Send code to optimize');
        });

        // Tool actions
        this.bot.action('tool:convert', (ctx) => {
            this.userModes.set(ctx.from.id, 'convert');
            ctx.editMessageText(
                '*🔄 Format Converter*\n\nSend content with conversion instructions.\n\nExamples:\n• "Convert this JSON to YAML: {...}"\n• "Convert Python to JavaScript: ..."\n• "Convert CSV to JSON table"',
                { parse_mode: 'Markdown' }
            );
            ctx.answerCbQuery('Ready for conversion');
        });

        this.bot.action('tool:docs', (ctx) => {
            this.userModes.set(ctx.from.id, 'docs');
            ctx.editMessageText(MESSAGES.awaitingInput('docs'), { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Send code for documentation');
        });

        this.bot.action('tool:tests', (ctx) => {
            this.userModes.set(ctx.from.id, 'tests');
            ctx.editMessageText(MESSAGES.awaitingInput('tests'), { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Send code for test generation');
        });

        this.bot.action('tool:snippets', (ctx) => {
            ctx.editMessageText(MESSAGES.snippetsMenu, { parse_mode: 'Markdown', ...MENUS.snippets() });
            ctx.answerCbQuery();
        });

        // Snippet actions
        const snippetTemplates = {
            python: '```python\ndef main():\n    """Main entry point."""\n    print("Hello, Boss Marc!")\n\nif __name__ == "__main__":\n    main()\n```',
            javascript: '```javascript\n// BossM Assistant Snippet\nconst main = async () => {\n  console.log("Hello, Boss Marc!");\n};\n\nmain().catch(console.error);\n```',
            typescript: '```typescript\ninterface Config {\n  name: string;\n  version: string;\n}\n\nconst config: Config = {\n  name: "BossM",\n  version: "1.0.0"\n};\n\nconsole.log(config);\n```',
            rust: '```rust\nfn main() {\n    println!("Hello, Boss Marc!");\n}\n```',
            go: '```go\npackage main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, Boss Marc!")\n}\n```',
            java: '```java\npublic class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, Boss Marc!");\n    }\n}\n```'
        };

        Object.keys(snippetTemplates).forEach(lang => {
            this.bot.action(`snippet:${lang}`, (ctx) => {
                ctx.replyWithMarkdown(`*${lang.charAt(0).toUpperCase() + lang.slice(1)} Template:*\n\n${snippetTemplates[lang]}`, MENUS.afterResponse());
                ctx.answerCbQuery(`${lang} snippet`);
            });
        });

        // Settings actions
        this.bot.action('setting:clear', (ctx) => {
            this.userSessions.set(ctx.from.id, []);
            ctx.editMessageText('✅ *History Cleared*\n\nYour conversation history has been deleted.', { parse_mode: 'Markdown', ...MENUS.settings() });
            ctx.answerCbQuery('History cleared');
        });

        this.bot.action('setting:reset', (ctx) => {
            this.userSessions.set(ctx.from.id, []);
            this.userModes.delete(ctx.from.id);
            ctx.editMessageText('🔄 *Session Reset*\n\nFresh start! All data cleared.', { parse_mode: 'Markdown', ...MENUS.main() });
            ctx.answerCbQuery('Session reset');
        });

        this.bot.action('setting:info', async (ctx) => {
            const history = this.userSessions.get(ctx.from.id) || [];
            const mode = this.userModes.get(ctx.from.id) || 'none';
            const info = `
📊 *Session Info*

User ID: \`${ctx.from.id}\`
Messages in history: ${history.length}
Current mode: ${mode}
Session active: ✅`;
            ctx.editMessageText(info, { parse_mode: 'Markdown', ...MENUS.settings() });
            ctx.answerCbQuery();
        });

        this.bot.action('setting:model', async (ctx) => {
            const status = await this.checkOllama();
            const info = `
🤖 *Model Info*

Backend: Claude Code CLI (OAuth - FREE!)
Primary: \`${CONFIG.claude.model}\`
Fallback: \`${CONFIG.claude.fallbackModel}\`
Status: ${status.status}

Available models:
${status.available.slice(0, 5).map(m => `• ${m}`).join('\n') || 'N/A'}`;
            ctx.editMessageText(info, { parse_mode: 'Markdown', ...MENUS.settings() });
            ctx.answerCbQuery();
        });

        // ============================================
        // Brotherhood Menu Handlers
        // ============================================

        // Brotherhood main menu
        this.bot.action('menu:brotherhood', (ctx) => {
            ctx.editMessageText('🤝 *Brotherhood Watchdog*\n\nMonitor and manage all AI Brotherhood members.\n\n_All members watch each other._', { parse_mode: 'Markdown', ...MENUS.brotherhood() });
            ctx.answerCbQuery();
        });

        // Brotherhood - Agents submenu
        this.bot.action('menu:bh_agents', (ctx) => {
            ctx.editMessageText('🤖 *Brotherhood - AI Agents*\n\nSelect an agent to check/fix:', { parse_mode: 'Markdown', ...MENUS.bh_agents() });
            ctx.answerCbQuery();
        });

        // Brotherhood - Services submenu
        this.bot.action('menu:bh_services', (ctx) => {
            ctx.editMessageText('🔌 *Brotherhood - Services*\n\nSelect a service to check/fix:', { parse_mode: 'Markdown', ...MENUS.bh_services() });
            ctx.answerCbQuery();
        });

        // Brotherhood - All status
        this.bot.action('bh:status', async (ctx) => {
            ctx.answerCbQuery('Checking Brotherhood...');
            try {
                const { stdout } = await execAsync('/srv/scripts/brotherhood-watchdog.sh status 2>&1', { timeout: 30000 });
                const lines = stdout.split('\n').filter(l => l.includes('Running:'));

                let statusMsg = '🤝 *Brotherhood Status*\n\n';
                for (const line of lines) {
                    const match = line.match(/^(\S+)\s+Running:\s+(\S+)\s+Healthy:\s+(\S+)/);
                    if (match) {
                        const [, name, running, healthy] = match;
                        const icon = running === '✅' && healthy === '✅' ? '✅' : '❌';
                        statusMsg += `${icon} *${name}*\n`;
                    }
                }
                statusMsg += `\n_${new Date().toLocaleTimeString()}_`;

                ctx.editMessageText(statusMsg, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
            } catch (e) {
                ctx.editMessageText(`❌ Error: ${e.message}`, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
            }
        });

        // Brotherhood - Fix all
        this.bot.action('bh:fixall', async (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) {
                return ctx.answerCbQuery('Only Boss Marc can fix', { show_alert: true });
            }
            ctx.answerCbQuery('Fixing Brotherhood...');
            ctx.editMessageText('🔧 *Fixing all Brotherhood members...*', { parse_mode: 'Markdown' });

            try {
                const { stdout } = await execAsync('/srv/scripts/brotherhood-watchdog.sh fix 2>&1', { timeout: 120000 });
                const summary = stdout.split('\n').slice(-8).join('\n');
                ctx.editMessageText(`🔧 *Fix Results*\n\n\`\`\`\n${summary}\n\`\`\``, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
            } catch (e) {
                ctx.editMessageText(`❌ Fix failed: ${e.message}`, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
            }
        });

        // Brotherhood - Fix individual members
        const bhMembers = ['clawdbot', 'bantay-bot', 'pareng-boyong', 'ollama', 'silvera', 'vault', 'n8n', 'bantay-api'];
        bhMembers.forEach(member => {
            this.bot.action(`bh:fix:${member}`, async (ctx) => {
                ctx.answerCbQuery(`Checking ${member}...`);

                try {
                    const { stdout: checkOut } = await execAsync(`/srv/scripts/brotherhood-watchdog.sh check ${member} 2>&1`, { timeout: 15000 });
                    const isOk = checkOut.trim() === 'OK';

                    if (isOk) {
                        ctx.editMessageText(`✅ *${member}*\n\nStatus: Healthy`, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
                    } else {
                        if (!this.isAuthorized(ctx.from.id)) {
                            return ctx.editMessageText(`⚠️ *${member}* needs fix.\n\nOnly Boss Marc can auto-fix.`, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
                        }

                        ctx.editMessageText(`🔧 *Fixing ${member}...*`, { parse_mode: 'Markdown' });
                        const { stdout: fixOut } = await execAsync(`/srv/scripts/brotherhood-watchdog.sh fix ${member} 2>&1`, { timeout: 60000 });
                        const success = fixOut.includes('healthy') || fixOut.includes('fixed');
                        const icon = success ? '✅' : '⚠️';
                        ctx.editMessageText(`${icon} *${member}*\n\n${fixOut.slice(-200)}`, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
                    }
                } catch (e) {
                    ctx.editMessageText(`❌ Error: ${e.message}`, { parse_mode: 'Markdown', ...MENUS.brotherhood() });
                }
            });
        });

        // Admin menu
        this.bot.action('menu:admin', (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) {
                ctx.answerCbQuery('Access denied', { show_alert: true });
                return;
            }
            ctx.editMessageText(MESSAGES.adminMenu, { parse_mode: 'Markdown', ...MENUS.admin() });
            ctx.answerCbQuery('Admin Panel');
        });

        // Admin actions
        this.bot.action('admin:fix_myserverbot', async (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) {
                ctx.editMessageText(MESSAGES.unauthorized, { parse_mode: 'Markdown', ...MENUS.main() });
                ctx.answerCbQuery('Access denied', { show_alert: true });
                return;
            }
            ctx.editMessageText(
                '🔧 *Fix Myserverbot*\n\nThis will restart the Clawdbot gateway service.\n\nProceed?',
                { parse_mode: 'Markdown', ...MENUS.confirmAdmin('fix_myserverbot', 'Restart') }
            );
            ctx.answerCbQuery();
        });

        this.bot.action('admin:brotherhood', async (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) {
                ctx.answerCbQuery('Access denied', { show_alert: true });
                return;
            }
            ctx.answerCbQuery('Checking Brotherhood...');
            await this.showBrotherhoodStatus(ctx);
        });

        this.bot.action('admin:restart_bantay', (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) {
                ctx.answerCbQuery('Access denied', { show_alert: true });
                return;
            }
            ctx.editMessageText(
                '🔄 *Restart Bantay*\n\nThis will restart the Bantay API service.\n\nProceed?',
                { parse_mode: 'Markdown', ...MENUS.confirmAdmin('restart_bantay', 'Restart') }
            );
            ctx.answerCbQuery();
        });

        this.bot.action('admin:health', async (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) {
                ctx.answerCbQuery('Access denied', { show_alert: true });
                return;
            }
            ctx.answerCbQuery('Checking health...');
            await this.showSystemHealth(ctx);
        });

        this.bot.action('admin:emergency', (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) {
                ctx.answerCbQuery('Access denied', { show_alert: true });
                return;
            }
            ctx.editMessageText(
                '🚨 *Emergency Restart*\n\n⚠️ This will restart ALL Brotherhood services!\n\nOnly use if multiple services are unresponsive.\n\nProceed?',
                { parse_mode: 'Markdown', ...MENUS.confirmAdmin('emergency', 'Emergency Restart') }
            );
            ctx.answerCbQuery();
        });

        // Admin confirmations
        this.bot.action('confirm_admin:fix_myserverbot', async (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) return;
            ctx.editMessageText('🔄 *Restarting Myserverbot...*\n\nPlease wait...', { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Restarting...');
            await this.restartService(ctx, 'myserverbot');
        });

        this.bot.action('confirm_admin:restart_bantay', async (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) return;
            ctx.editMessageText('🔄 *Restarting Bantay...*\n\nPlease wait...', { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Restarting...');
            await this.restartService(ctx, 'bantay-api');
        });

        this.bot.action('confirm_admin:emergency', async (ctx) => {
            if (!this.isAuthorized(ctx.from.id)) return;
            ctx.editMessageText('🚨 *Emergency Restart in progress...*\n\nRestarting all services...', { parse_mode: 'Markdown' });
            ctx.answerCbQuery('Emergency restart...');
            await this.emergencyRestart(ctx);
        });

        // Quick actions
        this.bot.action('action:status', async (ctx) => {
            await this.showStatus(ctx, true);
            ctx.answerCbQuery();
        });

        this.bot.action('action:help', (ctx) => {
            ctx.editMessageText(MESSAGES.help, { parse_mode: 'Markdown', ...MENUS.main() });
            ctx.answerCbQuery();
        });

        this.bot.action('action:home', (ctx) => {
            this.userModes.delete(ctx.from.id);
            const userName = ctx.from.first_name || 'Boss';
            ctx.editMessageText(MESSAGES.welcome(userName), { parse_mode: 'Markdown', ...MENUS.main() });
            ctx.answerCbQuery('Home');
        });

        this.bot.action('action:followup', (ctx) => {
            ctx.reply('Send your follow-up question:');
            ctx.answerCbQuery();
        });

        this.bot.action('action:new', (ctx) => {
            this.userModes.delete(ctx.from.id);
            ctx.replyWithMarkdown(MESSAGES.mainMenu, MENUS.main());
            ctx.answerCbQuery('New query');
        });
    }

    // Authorization check
    isAuthorized(userId) {
        return CONFIG.bot.authorizedUsers.includes(userId);
    }

    // Restart a Brotherhood service
    async restartService(ctx, service) {
        const userName = ctx.from.first_name || 'Admin';
        console.log(`[BossM] [ADMIN] ${userName} restarting ${service}`);

        try {
            let result;

            if (service === 'myserverbot') {
                // Try multiple restart methods for Clawdbot
                try {
                    // Method 1: systemctl --user
                    result = await execAsync('systemctl --user restart clawdbot-gateway.service 2>&1', { timeout: 30000 });
                } catch (e1) {
                    try {
                        // Method 2: pkill and restart
                        await execAsync('pkill -f clawdbot-gateway || true');
                        await new Promise(r => setTimeout(r, 2000));
                        result = await execAsync('systemctl --user start clawdbot-gateway.service 2>&1', { timeout: 30000 });
                    } catch (e2) {
                        // Method 3: Use brotherhood control script
                        result = await execAsync('/srv/scripts/brotherhood-control.sh restart myserverbot 2>&1', { timeout: 30000 });
                    }
                }
            } else if (service === 'bantay-api') {
                result = await execAsync('pm2 restart bantay-api 2>&1', { timeout: 30000 });
            } else {
                result = await execAsync(`/srv/scripts/brotherhood-control.sh restart ${service} 2>&1`, { timeout: 30000 });
            }

            // Verify service is running
            await new Promise(r => setTimeout(r, 3000));

            let status = 'unknown';
            try {
                if (service === 'myserverbot') {
                    const check = await execAsync('pgrep -f clawdbot-gateway >/dev/null && echo "running" || echo "stopped"');
                    status = check.stdout.trim();
                } else if (service === 'bantay-api') {
                    const check = await execAsync('pm2 jlist 2>/dev/null | jq -r ".[] | select(.name==\\"bantay-api\\") | .pm2_env.status"');
                    status = check.stdout.trim() || 'unknown';
                }
            } catch (e) {
                status = 'check failed';
            }

            const successMsg = `
✅ *Service Restarted*

*Service:* ${service}
*Status:* ${status === 'running' || status === 'online' ? '✅ Running' : '⚠️ ' + status}
*Time:* ${new Date().toLocaleTimeString()}

_Action logged_`;

            ctx.editMessageText(successMsg, { parse_mode: 'Markdown', ...MENUS.admin() });

            // Log to telegram alert
            await execAsync(`/srv/scripts/telegram-alert.sh "INFO" "Admin: ${userName} restarted ${service} via BossM Assistant" 2>/dev/null || true`);

        } catch (err) {
            console.error(`[BossM] [ADMIN] Restart failed:`, err);
            const errorMsg = `
❌ *Restart Failed*

*Service:* ${service}
*Error:* ${err.message}

Try using emergency restart or check manually.`;
            ctx.editMessageText(errorMsg, { parse_mode: 'Markdown', ...MENUS.admin() });
        }
    }

    // Show Brotherhood status
    async showBrotherhoodStatus(ctx) {
        try {
            const result = await execAsync('/srv/scripts/brotherhood-control.sh status 2>&1 | head -30', { timeout: 15000 });

            // Parse the output for a cleaner display
            let statusText = `
🤝 *Brotherhood Status*
_${new Date().toLocaleTimeString()}_

`;
            // Check individual services
            const services = [
                { name: 'Myserverbot', check: 'pgrep -f clawdbot-gateway' },
                { name: 'Bantay (Ollama)', check: 'systemctl is-active ollama' },
                { name: 'Bantay API', check: 'pm2 pid bantay-api' },
                { name: 'Vault', check: 'systemctl is-active vault' },
                { name: 'Silvera', check: 'pm2 pid silvera' },
                { name: 'BossM Assistant', check: 'echo online' }
            ];

            for (const svc of services) {
                try {
                    await execAsync(svc.check + ' >/dev/null 2>&1');
                    statusText += `✅ *${svc.name}:* Online\n`;
                } catch {
                    statusText += `❌ *${svc.name}:* Offline\n`;
                }
            }

            statusText += `
_Use Fix buttons if any service is down_`;

            ctx.editMessageText(statusText, { parse_mode: 'Markdown', ...MENUS.admin() });
        } catch (err) {
            ctx.editMessageText(`❌ Failed to get status: ${err.message}`, { parse_mode: 'Markdown', ...MENUS.admin() });
        }
    }

    // Show system health
    async showSystemHealth(ctx) {
        try {
            // Get system metrics
            const [diskResult, memResult, cpuResult, uptimeResult] = await Promise.all([
                execAsync("df -h / | tail -1 | awk '{print $5}'"),
                execAsync("free | grep Mem | awk '{printf \"%.1f\", $3/$2 * 100}'"),
                execAsync("top -bn1 | grep 'Cpu(s)' | awk '{print $2}' | cut -d'%' -f1"),
                execAsync("uptime -p")
            ]);

            // Get security status
            let sshFails = '0';
            let bannedIPs = '0';
            try {
                const sshResult = await execAsync("journalctl -u ssh --since '1 hour ago' 2>/dev/null | grep -c 'Failed password' || echo 0");
                sshFails = sshResult.stdout.trim();
                const banResult = await execAsync("fail2ban-client status sshd 2>/dev/null | grep 'Currently banned' | awk '{print $NF}' || echo 0");
                bannedIPs = banResult.stdout.trim();
            } catch {}

            const healthText = `
📊 *System Health*
_${new Date().toLocaleTimeString()}_

*Resources:*
💾 Disk: ${diskResult.stdout.trim()} used
🧠 Memory: ${memResult.stdout.trim()}% used
⚡ CPU: ${cpuResult.stdout.trim()}%
⏱ Uptime: ${uptimeResult.stdout.trim().replace('up ', '')}

*Security:*
🔐 SSH failures (1h): ${sshFails}
🚫 Banned IPs: ${bannedIPs}
🛡️ Firewall: Tailscale-only

*Threat Level:* ${parseInt(sshFails) > 10 ? '⚠️ Medium' : '✅ Low'}`;

            ctx.editMessageText(healthText, { parse_mode: 'Markdown', ...MENUS.admin() });
        } catch (err) {
            ctx.editMessageText(`❌ Health check failed: ${err.message}`, { parse_mode: 'Markdown', ...MENUS.admin() });
        }
    }

    // Emergency restart all services
    async emergencyRestart(ctx) {
        const userName = ctx.from.first_name || 'Admin';
        console.log(`[BossM] [ADMIN] ${userName} triggered EMERGENCY RESTART`);

        try {
            // Alert first
            await execAsync(`/srv/scripts/telegram-alert.sh "CRITICAL" "EMERGENCY RESTART triggered by ${userName} via BossM Assistant" 2>/dev/null || true`);

            const steps = [];

            // Restart key services in order
            const services = [
                { name: 'Vault', cmd: 'systemctl restart vault' },
                { name: 'Ollama', cmd: 'systemctl restart ollama' },
                { name: 'Myserverbot', cmd: 'systemctl --user restart clawdbot-gateway.service || /srv/scripts/brotherhood-control.sh restart myserverbot' },
                { name: 'Bantay API', cmd: 'pm2 restart bantay-api' },
                { name: 'Silvera', cmd: 'pm2 restart silvera' }
            ];

            for (const svc of services) {
                try {
                    await execAsync(svc.cmd, { timeout: 30000 });
                    steps.push(`✅ ${svc.name}`);
                } catch {
                    steps.push(`❌ ${svc.name}`);
                }
                await new Promise(r => setTimeout(r, 2000));
            }

            const resultMsg = `
🚨 *Emergency Restart Complete*

${steps.join('\n')}

_${new Date().toLocaleTimeString()}_

Check Brotherhood Status to verify all services.`;

            ctx.editMessageText(resultMsg, { parse_mode: 'Markdown', ...MENUS.admin() });

        } catch (err) {
            ctx.editMessageText(`❌ Emergency restart failed: ${err.message}`, { parse_mode: 'Markdown', ...MENUS.admin() });
        }
    }

    async showStatus(ctx, isCallback = false) {
        const status = await this.checkOllama();
        const history = this.userSessions.get(ctx.from.id) || [];

        const statusText = `
📊 *System Status*

*Bot:* ✅ Online
*AI Backend:* ${status.status === 'Online' ? '✅' : '❌'} ${status.status}
*Model:* \`${status.model}\`
*Your History:* ${history.length} messages

_Last checked: ${new Date().toLocaleTimeString()}_`;

        if (isCallback) {
            ctx.editMessageText(statusText, { parse_mode: 'Markdown', ...MENUS.main() });
        } else {
            ctx.replyWithMarkdown(statusText, MENUS.main());
        }
    }

    async handleQuery(ctx, query, mode = 'default') {
        const userId = ctx.from.id;
        const userName = ctx.from.first_name || 'User';

        console.log(`[BossM] [${mode}] Query from ${userName}: ${query.substring(0, 50)}...`);

        await ctx.sendChatAction('typing');

        try {
            if (!this.userSessions.has(userId)) {
                this.userSessions.set(userId, []);
            }
            const history = this.userSessions.get(userId);

            // Build prompt based on mode
            const systemPrompt = PROMPTS[mode] || PROMPTS.default;

            const messages = [
                { role: 'system', content: systemPrompt },
                ...history.slice(-10),
                { role: 'user', content: query }
            ];

            const response = await this.callOllama(messages);

            history.push({ role: 'user', content: query });
            history.push({ role: 'assistant', content: response });

            if (history.length > 20) {
                history.splice(0, history.length - 20);
            }

            // Clear mode after response
            this.userModes.delete(userId);

            await this.sendLongMessage(ctx, response, true);

        } catch (err) {
            console.error('[BossM] Query error:', err);
            ctx.reply(`❌ Error: ${err.message}`, MENUS.main());
        }
    }

    async callOllama(messages) {
        // Using Claude Code CLI (OAuth subscription - NO API COSTS!)
        try {
            // Extract the user message from the messages array
            const userMsg = messages.find(m => m.role === 'user')?.content || '';
            const systemMsg = messages.find(m => m.role === 'system')?.content || '';
            
            // Combine system prompt with user message
            const fullPrompt = systemMsg ? `${systemMsg}\n\n${userMsg}` : userMsg;
            
            console.log(`[BossM] Calling Claude Code CLI (OAuth - free!): ${fullPrompt.slice(0, 50)}...`);
            
            const result = await ClaudeBridge.chat(fullPrompt, 0, {
                workDir: '/srv/apps',
                model: 'sonnet',
                timeout: 120000
            });
            
            if (result.success && result.output) {
                return result.output;
            } else {
                console.error('[BossM] Claude CLI error:', result.error);
                return `Sorry, I encountered an error: ${result.error || 'Unknown error'}`;
            }
        } catch (err) {
            console.error('[BossM] Claude CLI error:', err.message);
            return `Sorry, I encountered an error: ${err.message}`;
        }
    }

    async checkOllama() {
        // Check Claude Code CLI (OAuth)
        try {
            const status = await ClaudeBridge.isAvailable();
            if (status.available) {
                return {
                    status: 'Online (Claude CLI - OAuth)',
                    model: 'sonnet (subscription)',
                    available: ['sonnet', 'opus', 'haiku'],
                    note: 'Using Claude Max subscription - NO API COSTS!'
                };
            }
            return { status: 'Offline', model: 'N/A', available: [] };
        } catch {
            return { status: 'Offline', model: 'N/A', available: [] };
        }
    }

    async sendLongMessage(ctx, text, showMenu = false) {
        const maxLength = 4000;
        const keyboard = showMenu ? MENUS.afterResponse() : undefined;

        if (text.length <= maxLength) {
            await ctx.replyWithMarkdown(text, keyboard).catch(() => ctx.reply(text, keyboard));
            return;
        }

        const chunks = [];
        let remaining = text;

        while (remaining.length > 0) {
            if (remaining.length <= maxLength) {
                chunks.push(remaining);
                break;
            }
            let splitIndex = remaining.lastIndexOf('\n', maxLength);
            if (splitIndex === -1 || splitIndex < maxLength / 2) splitIndex = maxLength;
            chunks.push(remaining.substring(0, splitIndex));
            remaining = remaining.substring(splitIndex).trim();
        }

        for (let i = 0; i < chunks.length; i++) {
            const isLast = i === chunks.length - 1;
            const kb = isLast && showMenu ? keyboard : undefined;
            await ctx.replyWithMarkdown(chunks[i], kb).catch(() => ctx.reply(chunks[i], kb));
            await new Promise(r => setTimeout(r, 100));
        }
    }

    async start() {
        await this.initialize();
        await this.bot.launch();

        console.log(`[BossM] ${CONFIG.bot.name} is running!`);
        console.log(`[BossM] Bot: ${CONFIG.bot.username}`);
        console.log(`[BossM] Features: Interactive menus, Code tools, Multiple modes`);

        process.once('SIGINT', () => this.bot.stop('SIGINT'));
        process.once('SIGTERM', () => this.bot.stop('SIGTERM'));
    }
}

// Health Server for Brotherhood Watchdog
function startHealthServer() {
    const server = http.createServer(async (req, res) => {
        if (req.url === '/health' || req.url === '/') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: 'ok',
                service: 'bossm-assistant',
                timestamp: new Date().toISOString()
            }));
        } else if (req.url === '/brotherhood') {
            try {
                const { stdout } = await execAsync('/srv/scripts/brotherhood-watchdog.sh json 2>/dev/null');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(stdout);
            } catch (e) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: e.message }));
            }
        } else {
            res.writeHead(404);
            res.end('Not Found');
        }
    });

    server.listen(HEALTH_PORT, '127.0.0.1', () => {
        console.log(`[BossM] Health server running on port ${HEALTH_PORT}`);
    });

    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.log(`[BossM] Health port ${HEALTH_PORT} in use, skipping`);
        } else {
            console.error('[BossM] Health server error:', err.message);
        }
    });
}

// Brotherhood Background Monitor
function startBrotherhoodMonitor() {
    const MONITOR_INTERVAL = 120000; // 2 minutes
    const SELF_NAME = 'bossm-assistant';

    console.log(`[BossM] Starting Brotherhood monitor (interval: ${MONITOR_INTERVAL}ms)`);

    const checkAndFix = async () => {
        try {
            const { stdout } = await execAsync('/srv/scripts/brotherhood-watchdog.sh json 2>/dev/null', { timeout: 30000 });
            const status = JSON.parse(stdout);

            for (const [name, data] of Object.entries(status.members || {})) {
                if (name === SELF_NAME) continue;

                if (!data.running || !data.healthy) {
                    console.log(`[BossM] Brotherhood: ${name} appears unhealthy, attempting fix...`);

                    try {
                        await execAsync(`/srv/scripts/brotherhood-watchdog.sh fix ${name} 2>/dev/null`, { timeout: 60000 });
                        console.log(`[BossM] Brotherhood: ${name} fix attempted`);
                    } catch (e) {
                        console.log(`[BossM] Brotherhood: ${name} fix failed - ${e.message}`);
                    }
                }
            }
        } catch (e) {
            // Silent fail - other brothers will catch issues
        }
    };

    // Initial check after 60 seconds
    setTimeout(checkAndFix, 60000);

    // Regular checks
    setInterval(checkAndFix, MONITOR_INTERVAL);
}

// Start health server and brotherhood monitor immediately
startHealthServer();
startBrotherhoodMonitor();

const assistant = new BossMAssistant();
assistant.start().catch(err => {
    console.error('[BossM] Fatal error:', err);
    process.exit(1);
});
