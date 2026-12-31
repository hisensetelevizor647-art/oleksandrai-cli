/**
 * OleksandrAi Authentication & Usage Limit System (Firebase Compat Version)
 * Supporting file:// protocol via global firebase namespace
 */

const firebaseConfig = {
    apiKey: "AIzaSyC9LEhBI--8tzwRy61XZbafupcP0NcnIi4",
    authDomain: "oleksandrai-f5565.firebaseapp.com",
    projectId: "oleksandrai-f5565",
    storageBucket: "oleksandrai-f5565.firebasestorage.app",
    messagingSenderId: "1034187669203",
    appId: "1:1034187669203:web:dfff76fe755ccf9cb15e26",
    measurementId: "G-1F5YQDYNK5"
};

// Initialize Firebase (Global Namespace)
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}

const auth = firebase.auth();
const db = (typeof firebase.firestore === 'function') ? firebase.firestore() : null;
const analytics = (typeof firebase.analytics === 'function') ? firebase.analytics() : null;
const googleProvider = new firebase.auth.GoogleAuthProvider();

/* Limit Configuration */
const FREE_LIMIT = 10;
const STORAGE_KEYS = {
    USAGE: "oa_usage_counter",
};

/* Turnstile Configuration */
const TURNSTILE_SITE_KEY = "0x4AAAAAACaReZTJLCrvUSWB";

class AuthSystem {
    constructor() {
        this.currentUser = null;
        this.usageCount = parseInt(localStorage.getItem(STORAGE_KEYS.USAGE) || '0', 10);
        this.turnstileWidgetId = null;
        this.onUserChangeCallbacks = [];
        this.authApiDisabled = false;
        this.init();
    }

    onUserChange(callback) {
        this.onUserChangeCallbacks.push(callback);
    }

    getTranslationsObject() {
        if (typeof translations !== 'undefined' && translations) return translations;
        if (typeof window !== 'undefined' && window.translations) return window.translations;
        return null;
    }

    getTextBundle() {
        const lang = localStorage.getItem('language') || 'uk';
        const dict = this.getTranslationsObject();
        if (!dict) return {};
        return dict[lang] || dict['uk'] || dict['en'] || {};
    }

    init() {
        // Enforce Protocol Check (Firebase requires http/https)
        if (location.protocol === 'file:') {
            console.warn("OA Auth: Firebase Auth does not support file:// protocol. Please use a local server (e.g. Live Server in VS Code, or 'npx serve').");
            // We'll show a non-intrusive warning on the login modal if opened
        }

        // Handle Redirect Result
        auth.getRedirectResult().then((result) => {
            if (result.user) {
                console.log("OA Auth: User signed in via redirect");
            }
        }).catch((error) => {
            console.error("OA Auth Redirect Error:", error);
        });

        // Listen for auth state changes
        auth.onAuthStateChanged((user) => {
            this.currentUser = user;
            this.updateUI(user);
            this.onUserChangeCallbacks.forEach(cb => cb(user));
        }, (error) => {
            const msg = this.normalizeErrorMessage(error);
            if (this.isIdentityToolkitDisabledError(msg)) {
                this.authApiDisabled = true;
                console.warn("OA Auth: Identity Toolkit API is disabled or not enabled for this Firebase project.");
            } else {
                console.error("OA Auth state listener error:", error);
            }
            this.currentUser = null;
            this.updateUI(null);
            this.onUserChangeCallbacks.forEach(cb => cb(null));
        });

        // Inject Styles, Turnstile Script & Modal immediately
        this.injectStyles();
        this.injectTurnstileScript();
        this.injectModal();

        // Polling to inject Header Controls (Robustness for all loading states)
        this.pollForHeader();
    }

    injectTurnstileScript() {
        if (document.getElementById('turnstile-script')) return;
        const script = document.createElement('script');
        script.id = 'turnstile-script';
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
    }

    pollForHeader() {
        const check = setInterval(() => {
            // We purposely don't return early if found, because navigating between "pages" (tabs)
            // in some SPA frameworks might remove it. But here we have separate HTMLs.
            // However, aggressive checking ensures we catch it if it renders late.
            this.injectHeaderControls();
        }, 500);

        // Stop polling after 10 seconds to save resources
        setTimeout(() => clearInterval(check), 10000);
    }

    injectStyles() {
        if (document.getElementById('oa-auth-styles')) return;
        const style = document.createElement('style');
        style.id = 'oa-auth-styles';
        style.textContent = `
            #oa-auth-modal {
                position: fixed;
                top: 0; left: 0; width: 100%; height: 100%;
                background: rgba(0,0,0,0.6);
                backdrop-filter: blur(8px);
                z-index: 99999;
                display: flex;
                align-items: center;
                justify-content: center;
                opacity: 0;
                pointer-events: none;
                transition: opacity 0.3s ease;
            }
            #oa-auth-modal.active {
                opacity: 1;
                pointer-events: auto;
            }
            .oa-auth-card {
                background: #fff;
                border-radius: 24px;
                padding: 32px;
                width: 90%;
                max-width: 400px;
                text-align: center;
                box-shadow: 0 20px 60px rgba(0,0,0,0.2);
                font-family: 'Inter', sans-serif;
                color: #1f1f1f;
                position: relative;
            }
            .oa-close-btn {
                position: absolute;
                top: 16px;
                right: 16px;
                background: none;
                border: none;
                font-size: 20px;
                cursor: pointer;
                color: #999;
            }
            .oa-auth-title {
                font-size: 24px;
                font-weight: 700;
                margin-bottom: 8px;
            }
            .oa-auth-subtitle {
                font-size: 14px;
                color: #666;
                margin-bottom: 24px;
            }
            .oa-auth-input {
                width: 100%;
                padding: 12px 16px;
                border: 1px solid #e0e0e0;
                border-radius: 12px;
                font-size: 16px;
                margin-bottom: 12px;
                outline: none;
            }
            .oa-auth-btn {
                width: 100%;
                padding: 14px;
                background: #000;
                color: #fff;
                border: none;
                border-radius: 12px;
                font-size: 16px;
                font-weight: 600;
                cursor: pointer;
                margin-top: 8px;
            }
            .oa-social-btn {
                width: 100%;
                padding: 12px;
                background: #fff;
                border: 1px solid #e0e0e0;
                border-radius: 12px;
                font-size: 14px;
                font-weight: 500;
                cursor: pointer;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 10px;
                margin-bottom: 12px;
            }
            .oa-social-btn:hover { background: #f9f9f9; }
            .oa-auth-divider {
                display: flex; align-items: center; margin: 20px 0; color: #999; font-size: 12px;
            }
            .oa-auth-divider::before, .oa-auth-divider::after {
                content: ''; flex: 1; height: 1px; background: #eee;
            }
            .oa-auth-divider span { padding: 0 10px; }
            
            /* Header Button */
            #oa-header-login-btn {
                padding: 8px 16px;
                background: #000;
                color: #fff;
                border-radius: 20px;
                font-size: 13px;
                font-weight: 600;
                border: none;
                cursor: pointer;
                transition: transform 0.2s;
                white-space: nowrap;
            }
            #oa-header-login-btn:hover { transform: scale(1.05); }
            @media (max-width: 768px) {
                #oa-auth-control-container {
                    min-width: 0;
                }
                #oa-header-login-btn {
                    padding: 6px 10px;
                    font-size: 12px;
                    max-width: 88px;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }
            }

            /* User Profile in Header */
            #oa-user-profile-wrapper {
                position: relative;
                display: flex;
                align-items: center;
            }
            #oa-user-profile {
                display: flex;
                align-items: center;
                gap: 8px;
                cursor: pointer;
                padding: 4px;
                border-radius: 20px;
                border: 1px solid #eee;
                background: #fff;
                transition: background 0.2s;
            }
            #oa-user-profile:hover {
                background: #f5f5f5;
            }
            #oa-user-profile img {
                width: 28px; height: 28px; border-radius: 50%; object-fit: cover;
            }
            
            /* Profile Dropdown */
            #oa-profile-dropdown {
                position: absolute;
                top: calc(100% + 10px);
                right: 0;
                width: 200px;
                background: #fff;
                border-radius: 16px;
                box-shadow: 0 10px 25px rgba(0,0,0,0.1);
                border: 1px solid #eee;
                padding: 8px;
                display: none;
                flex-direction: column;
                z-index: 10000;
                animation: oa-fade-in 0.2s ease;
            }
            #oa-profile-dropdown.active {
                display: flex;
            }
            @keyframes oa-fade-in {
                from { opacity: 0; transform: translateY(-10px); }
                to { opacity: 1; transform: translateY(0); }
            }
            .oa-dropdown-item {
                padding: 10px 14px;
                border-radius: 10px;
                font-size: 14px;
                color: #333;
                cursor: pointer;
                display: flex;
                align-items: center;
                gap: 10px;
                transition: background 0.2s;
            }
            .oa-dropdown-item:hover {
                background: #f5f5f5;
            }
            .oa-dropdown-item.logout {
                color: #ef4444;
                font-weight: 600;
            }
            .oa-dropdown-item.logout:hover {
                background: rgba(239, 68, 68, 0.1);
            }
            .oa-dropdown-info {
                padding: 10px 14px;
                border-bottom: 1px solid #eee;
                margin-bottom: 5px;
            }
            #oa-profile-dropdown.active {
                display: flex !important;
                visibility: visible !important;
                opacity: 1 !important;
            }
            .oa-dropdown-email {
                font-size: 12px;
                color: #666;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }

            /* Turnstile Container */
            #oa-turnstile-container {
                margin: 10px 0;
                display: flex;
                justify-content: center;
                min-height: 65px;
            }

            /* Dark Mode */
            @media (prefers-color-scheme: dark) {
                .oa-auth-card { background: #1a1a1a; color: #fff; }
                .oa-auth-subtitle { color: #aaa; }
                .oa-auth-input { background: #2a2a2a; border-color: #333; color: #fff; }
                .oa-auth-btn { background: #fff; color: #000; }
                .oa-social-btn { background: #2a2a2a; border-color: #333; color: #fff; }
                .oa-social-btn:hover { background: #333; }
                #oa-user-profile { background: #2a2a2a; border-color: #333; color: #fff; }
            }
            /* Explicit Dark Mode Overrides for when class='dark' is present */
            body.dark #oa-user-profile, body.dark .oa-social-btn {
                 background: #2a2a2a; border-color: #333; color: white;
            }
            body.dark .oa-auth-card { background: #1a1a1a; color: white; }
            body.dark .oa-auth-input { background: #333; color: white; border-color: #444; }
            body.dark .oa-auth-btn { background: white; color: black; }

            body.dark #oa-profile-dropdown {
                background: #1a1a1a;
                border-color: #333;
                color: white;
            }
            body.dark .oa-dropdown-item { color: #eee; }
            body.dark .oa-dropdown-item:hover { background: #333; }
            body.dark .oa-dropdown-info { border-color: #333; }
            body.dark .oa-dropdown-email { color: #aaa; }

            /* Limit Reached Banner */
            #oa-limit-banner {
                background: #fef2f2;
                border-top: 1px solid #fee2e2;
                padding: 12px 16px;
                text-align: center;
                display: none;
                animation: oa-slide-up 0.3s ease;
            }
            #oa-limit-banner.active {
                display: block;
            }
            .oa-limit-text {
                font-size: 13px;
                color: #b91c1c;
                font-weight: 500;
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
            }
            .oa-limit-link {
                color: #b91c1c;
                text-decoration: underline;
                font-weight: 700;
                cursor: pointer;
            }
            @keyframes oa-slide-up {
                from { opacity: 0; transform: translateY(10px); }
                to { opacity: 1; transform: translateY(0); }
            }
            body.dark #oa-limit-banner {
                background: #450a0a;
                border-color: #7f1d1d;
            }
            body.dark .oa-limit-text {
                color: #fecaca;
            }
            body.dark .oa-limit-link {
                color: #fca5a5;
            }
        `;
        document.head.appendChild(style);
    }

    injectModal() {
        if (document.getElementById('oa-auth-modal')) return;
        const t = this.getTextBundle();

        const modal = document.createElement('div');
        modal.id = 'oa-auth-modal';
        modal.innerHTML = `
            <div class="oa-auth-card">
                <button class="oa-close-btn" onclick="Auth.hideModal()">&times;</button>
                <div class="oa-auth-title" id="oa-auth-title">${t['auth-welcome-title'] || 'Welcome'}</div>
                <div class="oa-auth-subtitle" id="oa-auth-desc">${t['auth-welcome-subtitle'] || 'Sign in enabled for OleksandrAi'}</div>

                <div id="oa-error-msg" style="color:#ef4444;font-size:12px;margin-bottom:10px;display:none;"></div>

                <button class="oa-social-btn" onclick="Auth.loginGoogle()">
                    <svg width="20" height="20" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.21.81-.63z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                    ${t['auth-google-btn'] || 'Continue with Google'}
                </button>

                <div class="oa-auth-divider"><span>${t['auth-email-divider'] || 'OR EMAIL'}</span></div>

                <input type="email" id="oa-email" class="oa-auth-input" placeholder="${t['auth-email-placeholder'] || 'Email'}" />
                <input type="password" id="oa-password" class="oa-auth-input" placeholder="${t['auth-password-placeholder'] || 'Password'}" />
                
                <div id="oa-turnstile-container"></div>

                <button class="oa-auth-btn" id="oa-submit-btn" onclick="Auth.loginEmail()">${t['auth-sign-in-btn'] || 'Sign In'}</button>
                
                <div style="margin-top:16px;font-size:12px;color:#666;" id="oa-toggle-text">
                    ${t['auth-no-account'] || 'No account?'} <a href="#" onclick="Auth.toggleMode()" style="color:#000;text-decoration:underline;">${t['auth-register-link'] || 'Register'}</a>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        // Inject Sync Modal
        const syncModal = document.createElement('div');
        syncModal.id = 'oa-sync-modal';
        syncModal.style.cssText = `
            position: fixed; top: 0; left: 0; width: 100%; height: 100%;
            background: rgba(0,0,0,0.8); backdrop-filter: blur(10px);
            z-index: 100000; display: none; align-items: center; justify-content: center;
            opacity: 0; transition: opacity 0.3s ease;
        `;
        syncModal.innerHTML = `
            <div class="oa-auth-card" style="max-width: 450px;">
                <button class="oa-close-btn" onclick="Auth.hideSyncModal()">&times;</button>
                <div class="oa-auth-title" data-t="sync-history">Синхронізація історії</div>
                <div class="oa-auth-subtitle">Перенесіть історію між вашими пристроями</div>
                
                <div id="oa-sync-main-view">
                    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-top: 20px;">
                        <button class="oa-auth-btn" onclick="Auth.prepareSyncSource()" style="height: auto; padding: 20px 10px;">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-bottom: 8px;"><path d="m5 12 7-7 7 7"/><path d="M12 19V5"/></svg>
                            <div style="font-size: 14px;" data-t="sync-send">Надіслати</div>
                        </button>
                        <button class="oa-auth-btn" onclick="Auth.prepareSyncTarget()" style="height: auto; padding: 20px 10px; background: #333;">
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-bottom: 8px;"><path d="m19 12-7 7-7-7"/><path d="M12 5v14"/></svg>
                <div id="oa-sync-main-view" style="text-align: center; margin-top: 20px;">
                    <div style="display: flex; flex-direction: column; gap: 12px;">
                        <button class="oa-auth-btn" style="background: var(--accent-color, #000); color: #fff;" onclick="Auth.prepareSyncSource()">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/></svg>
                            Надіслати історію (Генерувати QR)
                        </button>
                        <button class="oa-auth-btn" style="background: #f3f4f6; color: #000; border: 1px solid #e5e7eb;" onclick="Auth.prepareSyncTarget()">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 8px;"><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>
                            Отримати історію (Сканер / Код)
                        </button>
                    </div>
                    <p style="font-size: 13px; color: #666; margin-top: 20px;">
                        Використовуйте цю функцію для перенесення ваших чатів, налаштувань та проектів між пристроями.
                    </p>
                </div>

                <div id="oa-sync-source-view" style="display: none; text-align: center; margin-top: 20px;">
                    <div id="oa-sync-qr-container" style="margin: 0 auto 15px; width: 180px; height: 180px; background: #eee; border-radius: 12px; display: flex; align-items: center; justify-content: center;"></div>
                    <div id="oa-sync-code-display" style="font-size: 28px; font-weight: 800; letter-spacing: 4px; color: #000; margin-bottom: 10px;">------</div>
                    <p style="font-size: 14px; color: #666;">Відскануйте QR-код або введіть цей код на іншому пристрої.</p>
                    <button class="oa-auth-btn" style="margin-top: 15px; background: #eee; color: #333;" onclick="Auth.showSyncMain()">Назад</button>
                </div>

                <div id="oa-sync-target-view" style="display: none; text-align: center; margin-top: 20px;">
                    <div id="oa-qr-video-container" style="display: none; width: 100%; border-radius: 12px; overflow: hidden; margin-bottom: 15px; position: relative; background: #000;">
                        <video id="oa-qr-video" style="width: 100%; display: block;"></video>
                        <canvas id="oa-qr-canvas" hidden></canvas>
                    </div>
                    <div style="display: flex; gap: 8px; margin-bottom: 15px;">
                        <input type="text" id="oa-sync-input" placeholder="Введіть 6-значний код" style="flex: 1; padding: 12px; border: 1px solid #ddd; border-radius: 10px;" />
                        <button id="oa-sync-btn" class="oa-auth-btn" style="margin: 0; background: #000; color: #fff;" onclick="Auth.executeSync()">ОК</button>
                    </div>
                    ${/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ? `
                    <button id="oa-qr-start-btn" class="oa-auth-btn" style="background: #f3f4f6; color: #000; display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%;" onclick="Auth.startQRScanner()">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><path d="M7 7h2v2H7z"/><path d="M7 15h2v2H7z"/><path d="M15 7h2v2h-2z"/><path d="M15 15h2v2h-2z"/></svg>
                        Запустити камеру
                    </button>
                    ` : ''}
                    <button class="oa-auth-btn" style="margin-top: 15px; background: #eee; color: #333; width: 100%;" onclick="Auth.showSyncMain()">Назад</button>
                </div>

                <div id="oa-sync-status" style="margin-top: 15px; font-size: 13px; font-weight: 600;"></div>
            </div>
        `;
        document.body.appendChild(syncModal);
    }

    injectHeaderControls() {
        let container = document.getElementById('oa-auth-control-container');
        if (container) return; // Already injected

        container = document.createElement('div');
        container.id = 'oa-auth-control-container';
        container.style.display = 'flex';
        container.style.alignItems = 'center';
        container.style.gap = '10px';
        container.style.zIndex = '9999';

        let injected = false;

        // 1. Index.html (Main Chat) -> #header-actions
        const indexHeader = document.getElementById('header-actions');
        if (indexHeader) {
            if (indexHeader.firstChild) indexHeader.insertBefore(container, indexHeader.firstChild);
            else indexHeader.appendChild(container);
            injected = true;
        }

        // 2. Alexander.html (Test Mode) -> .header-right
        const alexanderHeader = document.querySelector('.header-right');
        if (!injected && alexanderHeader) {
            alexanderHeader.insertBefore(container, alexanderHeader.firstChild);
            injected = true;
        }

        // 3. Code.html (Code Editor) -> .sidebar-header or .new-chat-btn wrapper
        const codeSidebarHeader = document.querySelector('.sidebar-header');
        if (!injected && codeSidebarHeader) {
            container.style.marginLeft = 'auto';
            codeSidebarHeader.appendChild(container);
            injected = true;
        }

        // 5. Widgets.html -> .top-nav
        const widgetsHeader = document.querySelector('.top-nav');
        if (!injected && widgetsHeader) {
            container.style.pointerEvents = 'auto';
            widgetsHeader.appendChild(container);
            injected = true;
        }

        // 6. Voice.html or General Fallback (Top Right Fixed)
        if (!injected) {
            container.style.position = 'fixed';
            container.style.top = '24px';
            container.style.right = '90px';
            container.style.background = 'rgba(255,255,255,0.2)';
            container.style.backdropFilter = 'blur(10px)';
            container.style.padding = '6px 12px';
            container.style.borderRadius = '30px';
            container.style.border = '1px solid rgba(255,255,255,0.1)';
            container.style.boxShadow = '0 4px 6px rgba(0,0,0,0.1)';

            if (document.body.classList.contains('dark') ||
                getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)' ||
                document.title.includes('Voice')) {
                container.style.background = 'rgba(0,0,0,0.4)';
                container.style.color = 'white';
                container.style.borderColor = 'rgba(255,255,255,0.15)';
            }
            document.body.appendChild(container);
            injected = true;
        }

        // Render current state
        this.updateUI(this.currentUser);
    }

    updateUI(user) {
        const container = document.getElementById('oa-auth-control-container');
        if (!container) return;

        if (user) {
            const photoURL = user.photoURL || 'https://cdn-icons-png.flaticon.com/512/1144/1144760.png';
            container.innerHTML = `
                <div id="oa-user-profile-wrapper">
                    <div id="oa-user-profile" title="${user.email}" onclick="Auth.toggleProfileMenu(event)">
                        <img src="${photoURL}" alt="User">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><path d="m6 9 6 6 6-6"/></svg>
                    </div>
                    <div id="oa-profile-dropdown">
                        <div class="oa-dropdown-info">
                            <div style="font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;">${user.displayName || 'User'}</div>
                            <div class="oa-dropdown-email">${user.email}</div>
                        </div>
                        <div class="oa-dropdown-item" onclick="Auth.hideProfileMenu()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                            Profile Settings
                        </div>
                        <div class="oa-dropdown-item" onclick="handleShareApp()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
                            <span data-t="share-app">Поділитись</span>
                        </div>
                        <div class="oa-dropdown-item" onclick="Auth.showSyncModal()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>
                            <span data-t="sync-history">Перенести історію</span>
                        </div>
                        ${/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ? `
                        <div class="oa-dropdown-item" onclick="Auth.startQRFromMenu()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><path d="M7 7h2v2H7z"/><path d="M7 15h2v2H7z"/><path d="M15 7h2v2h-2z"/><path d="M15 15h2v2h-2z"/></svg>
                            <span>Сканер QR</span>
                        </div>
                        ` : `
                        <div class="oa-dropdown-item" onclick="Auth.showQRCodeFromMenu()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><path d="M7 7h2v2H7z"/><path d="M7 15h2v2H7z"/><path d="M15 7h2v2h-2z"/><path d="M15 15h2v2h-2z"/></svg>
                            <span>Мій QR-код</span>
                        </div>
                        `}
                        <div class="oa-dropdown-item logout" onclick="Auth.logout()">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                            <span data-t="auth-logout-btn">Вийти</span>
                        </div>
                    </div>
                </div>
            `;
            if (!this._globalClickAdded) {
                document.addEventListener('click', () => this.hideProfileMenu());
                this._globalClickAdded = true;
            }
            setTimeout(() => this.injectLogoutInSettings(), 1000);
        } else {
            const t = this.getTextBundle();
            container.innerHTML = `
                <button id="oa-header-login-btn" onclick="Auth.showModal()">${t['auth-login-link'] || t['auth-sign-in-btn'] || 'Login'}</button>
            `;
        }
        this.updateLimitUI();
    }

    toggleProfileMenu(event) {
        if (event) event.stopPropagation();
        const dropdown = document.getElementById('oa-profile-dropdown');
        if (dropdown) dropdown.classList.toggle('active');
    }

    hideProfileMenu() {
        const dropdown = document.getElementById('oa-profile-dropdown');
        if (dropdown) dropdown.classList.remove('active');
    }

    injectLogoutInSettings() {
        const existing = document.getElementById('oa-settings-logout');
        if (existing) return;

        const voiceSettings = document.querySelector('#avatar-modal .space-y-4');
        const modalSettings = document.querySelector('#settings-modal .modal-content');

        const btn = document.createElement('button');
        btn.id = 'oa-settings-logout';
        btn.textContent = "Logout Account";
        btn.style.width = "100%";
        btn.style.padding = "14px";
        btn.style.marginTop = "20px";
        btn.style.borderRadius = "20px";
        btn.style.border = "1px solid rgba(239, 68, 68, 0.2)";
        btn.style.background = "rgba(239, 68, 68, 0.1)";
        btn.style.color = "#ef4444";
        btn.style.fontWeight = "600";
        btn.style.cursor = "pointer";
        btn.style.transition = "all 0.2s";
        btn.onmouseover = () => btn.style.background = "rgba(239, 68, 68, 0.2)";
        btn.onmouseout = () => btn.style.background = "rgba(239, 68, 68, 0.1)";
        btn.onclick = () => this.logout();

        if (voiceSettings) {
            voiceSettings.appendChild(btn);
        } else if (modalSettings) {
            modalSettings.appendChild(btn);
        }
    }

    toggleMode() {
        this.isRegister = !this.isRegister;
        const title = document.getElementById('oa-auth-title');
        const desc = document.getElementById('oa-auth-desc');
        const btn = document.getElementById('oa-submit-btn');
        const toggle = document.getElementById('oa-toggle-text');

        const t = this.getTextBundle();
        this.renderTurnstile();

        if (this.isRegister) {
            title.textContent = t['auth-sign-up-btn'] || 'Register';
            desc.textContent = t['auth-welcome-subtitle'] || 'Create a new account';
            btn.textContent = t['auth-sign-up-btn'] || 'Sign Up';
            btn.onclick = () => this.registerEmail();
            toggle.innerHTML = `${t['auth-already-have-account'] || 'Already have an account?'} <a href="#" onclick="Auth.toggleMode()" style="color:#000;text-decoration:underline;">${t['auth-login-link'] || 'Login'}</a>`;
        } else {
            title.textContent = t['auth-welcome-title'] || 'Welcome';
            desc.textContent = t['auth-welcome-subtitle'] || 'Sign in enabled for OleksandrAi';
            btn.textContent = t['auth-sign-in-btn'] || 'Sign In';
            btn.onclick = () => this.loginEmail();
            toggle.innerHTML = `${t['auth-no-account'] || 'No account?'} <a href="#" onclick="Auth.toggleMode()" style="color:#000;text-decoration:underline;">${t['auth-register-link'] || 'Register'}</a>`;
        }
    }

    showModal() {
        const modal = document.getElementById('oa-auth-modal');
        modal.classList.add('active');
        document.getElementById('oa-error-msg').style.display = 'none';

        const t = this.getTextBundle();

        if (location.protocol === 'file:') {
            this.showError("Firebase Auth requires a local server (http/https). It will not work if you open the HTML file directly (file://).");
        }

        this.isRegister = false;
        document.getElementById('oa-auth-title').textContent = t['auth-welcome-title'] || 'Welcome';
        document.getElementById('oa-submit-btn').textContent = t['auth-sign-in-btn'] || 'Sign In';
        document.getElementById('oa-submit-btn').onclick = () => this.loginEmail();
        document.getElementById('oa-toggle-text').innerHTML = `${t['auth-no-account'] || 'No account?'} <a href="#" onclick="Auth.toggleMode()" style="color:#000;text-decoration:underline;">${t['auth-register-link'] || 'Register'}</a>`;

        if (this.authApiDisabled) {
            this.showError(this.getIdentityToolkitDisabledMessage());
        }
        this.setAuthButtonsDisabled(this.authApiDisabled);
        this.renderTurnstile();
    }

    hideModal() {
        document.getElementById('oa-auth-modal').classList.remove('active');
    }

    /* --- History Sync Logic --- */
    showSyncModal() {
        this.hideProfileMenu();
        const modal = document.getElementById('oa-sync-modal');
        modal.style.display = 'flex';
        setTimeout(() => modal.style.opacity = '1', 10);
        this.showSyncMain();
    }

    hideSyncModal() {
        const modal = document.getElementById('oa-sync-modal');
        modal.style.opacity = '0';
        if (this.qrScannerStream) {
            this.qrScannerStream.getTracks().forEach(track => track.stop());
            this.qrScannerStream = null;
        }
        setTimeout(() => modal.style.display = 'none', 300);
    }

    startQRFromMenu() {
        this.showSyncModal();
        this.prepareSyncTarget();
        this.startQRScanner();
    }

    showQRCodeFromMenu() {
        this.showSyncModal();
        this.prepareSyncSource();
    }

    showSyncMain() {
        document.getElementById('oa-sync-main-view').style.display = 'block';
        document.getElementById('oa-sync-source-view').style.display = 'none';
        document.getElementById('oa-sync-target-view').style.display = 'none';
        document.getElementById('oa-sync-status').textContent = '';
        if (this.qrScannerStream) {
            this.qrScannerStream.getTracks().forEach(track => track.stop());
            this.qrScannerStream = null;
        }
    }

    async prepareSyncSource() {
        const statusEl = document.getElementById('oa-sync-status');
        statusEl.textContent = "Збір даних...";
        statusEl.style.color = "#666";

        try {
            // Collect all history data
            const history = {
                chats: JSON.parse(localStorage.getItem('chatHistory') || '[]'),
                images: JSON.parse(localStorage.getItem('imageHistory') || '[]'),
                folders: JSON.parse(localStorage.getItem('projectFolders') || '[]'),
                widgets: JSON.parse(localStorage.getItem('widgets') || 'null'),
                settings: {
                    language: localStorage.getItem('language'),
                    theme: localStorage.getItem('theme'),
                    compactMode: localStorage.getItem('compactMode'),
                    accentColor: localStorage.getItem('accentColor'),
                    aiMode: localStorage.getItem('aiMode')
                }
            };

            // Generate unique 6-char code
            const syncCode = Math.random().toString(36).substring(2, 8).toUpperCase();

            // Upload to Firestore
            if (!db) throw new Error("Firestore not initialized");

            await db.collection('sync_history_transfers').doc(syncCode).set({
                data: JSON.stringify(history),
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                owner: this.currentUser ? this.currentUser.uid : 'anonymous'
            });

            // Display UI
            document.getElementById('oa-sync-main-view').style.display = 'none';
            document.getElementById('oa-sync-source-view').style.display = 'block';
            document.getElementById('oa-sync-code-display').textContent = syncCode;

            const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${syncCode}`;
        } catch (error) {
            this.showError(t['auth-security-unavailable'] || "Security check failed to load. Please refresh the page and try again.");
            return false;
        }

        if (!token) {
            this.showError(t['auth-security-check'] || "Please complete the security check.");
            return false;
        }
        return true;
    }

    async logout() {
        await auth.signOut();
        location.reload();
    }

    showError(msg) {
        const el = document.getElementById('oa-error-msg');
        const rawMessage = this.normalizeErrorMessage(msg);
        let displayMsg = rawMessage;

        // Specific handling for unauthorized domain error
        if (rawMessage && rawMessage.includes('auth/unauthorized-domain')) {
            const lang = localStorage.getItem('language') || 'uk';
            if (lang === 'uk') {
                displayMsg = "Цей домен не авторизовано у Firebase. Будь ласка, додайте 'oleksandraicli.netlify.app' у консолі Firebase (Authentication -> Settings -> Authorized domains).";
            } else if (lang === 'sk') {
                displayMsg = "Táto doména nie je autorizovaná vo Firebase. Pridajte 'oleksandraicli.netlify.app' v konzole Firebase (Authentication -> Settings -> Authorized domains).";
            } else {
                displayMsg = "This domain is not authorized in Firebase. Please add 'oleksandraicli.netlify.app' in the Firebase Console (Authentication -> Settings -> Authorized domains).";
            }
        }

        if (this.isIdentityToolkitDisabledError(rawMessage)) {
            this.authApiDisabled = true;
            this.setAuthButtonsDisabled(true);
            displayMsg = this.getIdentityToolkitDisabledMessage();
        }

        if (!el) {
            console.error(displayMsg);
            return;
        }

        el.textContent = displayMsg;
        el.style.display = 'block';
    }

    isLimited() {
        if (this.currentUser) return false;
        return this.usageCount >= FREE_LIMIT;
    }

    getRemainingRequests() {
        if (this.currentUser) return Infinity;
        return Math.max(0, FREE_LIMIT - this.usageCount);
    }

    check() {
        if (this.authApiDisabled) return true;
        if (this.currentUser) return true;

        if (this.usageCount >= FREE_LIMIT) {
            this.showModal();
            this.updateLimitUI();
            return false;
        }

        this.usageCount++;
        localStorage.setItem(STORAGE_KEYS.USAGE, this.usageCount.toString());

        if (this.usageCount >= FREE_LIMIT) {
            this.updateLimitUI();
        }

        return true;
    }

    injectLimitBanner() {
        const inputArea = document.querySelector('.input-panel') || document.body;
        if (!inputArea || document.getElementById('oa-limit-banner')) return;

        const t = this.getTextBundle();

        const banner = document.createElement('div');
        banner.id = 'oa-limit-banner';
        banner.innerHTML = `
            <div class="oa-limit-text">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>
                ${t['limit-banner-message'] || 'Ви досягли ліміту 10 безкоштовних повідомлень.'} 
                <span class="oa-limit-link" onclick="Auth.showModal()">${t['limit-banner-link'] || 'Зареєструйтеся'}</span>${t['limit-banner-suffix'] || ', щоб продовжувати без обмежень.'}
            </div>
        `;

        const inputContainer = document.querySelector('.prompt-input-container');
        if (inputContainer) {
            inputContainer.parentElement.insertBefore(banner, inputContainer);
        } else {
            document.body.appendChild(banner);
        }
    }

    updateLimitUI() {
        this.injectLimitBanner();
        const limited = this.authApiDisabled ? false : this.isLimited();
        const banner = document.getElementById('oa-limit-banner');

        if (banner) {
            if (limited) banner.classList.add('active');
            else banner.classList.remove('active');
        }
        if (document.body) {
            document.body.classList.toggle('oa-limit-banner-active', !!limited);
        }

        const chatInput = document.getElementById('chat-input') || document.querySelector('textarea');
        const sendBtn = document.getElementById('send-button') || document.querySelector('.send-btn');

        if (chatInput) {
            chatInput.disabled = limited;
            if (limited) {
                const t = this.getTextBundle();
                chatInput.placeholder = t['limit-placeholder'] || "Будь ласка, зареєструйтеся, щоб продовжити...";
            }
        }
        if (sendBtn) sendBtn.disabled = limited;

        if (window.state) {
            window.state.isUsageLimited = limited;
        }
    }

    /* --- Firestore History Sync --- */

    async saveChat(chatId, chatData) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('chats').doc(chatId).set(chatData);
        } catch (e) {
            console.error("Error saving chat:", e);
        }
    }

    async deleteChat(chatId) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('chats').doc(chatId).delete();
        } catch (e) {
            console.error("Error deleting chat:", e);
        }
    }

    async getChats() {
        if (!this.currentUser || !db) return [];
        try {
            const snapshot = await db.collection('users').doc(this.currentUser.uid)
                .collection('chats').orderBy('timestamp', 'desc').get();
            return snapshot.docs.map(doc => doc.data());
        } catch (e) {
            console.error("Error fetching chats:", e);
            return [];
        }
    }

    async saveImage(imageData) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('images').doc(imageData.id).set(imageData);
        } catch (e) {
            console.error("Error saving image:", e);
        }
    }

    async deleteImage(imageId) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('images').doc(imageId).delete();
        } catch (e) {
            console.error("Error deleting image:", e);
        }
    }

    async getImages() {
        if (!this.currentUser || !db) return [];
        try {
            const snapshot = await db.collection('users').doc(this.currentUser.uid)
                .collection('images').orderBy('timestamp', 'desc').get();
            return snapshot.docs.map(doc => doc.data());
        } catch (e) {
            console.error("Error fetching images:", e);
            return [];
        }
    }

    async saveProject(projectId, projectData) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('projects').doc(projectId).set(projectData);
        } catch (e) {
            console.error("Error saving project:", e);
        }
    }

    async deleteProject(projectId) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('projects').doc(projectId).delete();
        } catch (e) {
            console.error("Error deleting project:", e);
        }
    }

    async getProjects() {
        if (!this.currentUser || !db) return [];
        try {
            const snapshot = await db.collection('users').doc(this.currentUser.uid)
                .collection('projects').orderBy('id', 'desc').get();
            return snapshot.docs.map(doc => doc.data());
        } catch (e) {
            console.error("Error fetching projects:", e);
            return [];
        }
    }

    async saveTest(testId, testData) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('tests').doc(testId).set(testData);
        } catch (e) {
            console.error("Error saving test:", e);
        }
    }

    async deleteTest(testId) {
        if (!this.currentUser || !db) return;
        try {
            await db.collection('users').doc(this.currentUser.uid)
                .collection('tests').doc(testId).delete();
        } catch (e) {
            console.error("Error deleting test:", e);
        }
    }

    async getTests() {
        if (!this.currentUser || !db) return [];
        try {
            const snapshot = await db.collection('users').doc(this.currentUser.uid)
                .collection('tests').orderBy('timestamp', 'desc').get();
            return snapshot.docs.map(doc => doc.data());
        } catch (e) {
            console.error("Error fetching tests:", e);
            return [];
        }
    }
}

// Global Help Functions
window.handleShareApp = () => {
    const shareData = {
        title: 'OleksandrAi',
        text: 'OleksandrAi — універсальна платформа. Чат, експерименти, навчання та багато іншого.',
        url: 'https://oleksandraicli.netlify.app/'
    };

    if (navigator.share) {
        navigator.share(shareData).catch(err => console.log('Error sharing:', err));
    } else {
        // Fallback: Copy to clipboard
        navigator.clipboard.writeText(shareData.url).then(() => {
            alert('Посилання скопійовано у буфер обміну!');
        }).catch(err => console.log('Could not copy text: ', err));
    }
};

// Instantiate Global Auth
const initAuthSystem = () => {
    if (!window.Auth) {
        window.Auth = new AuthSystem();
    }
};

if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initAuthSystem);
} else {
    initAuthSystem();
}
