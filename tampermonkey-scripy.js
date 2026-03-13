// ==UserScript==
// @name         Doubao Math Renderer Pro (Shadow DOM Optimized)
// @namespace    https://qinggo.github.io
// @version      1.2.0
// @description  修复豆包插件生成的数学公式的渲染问题。
// @author       You
// @match        *://*/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

    // --- Configuration ---
    const SELECTORS = {
        host: 'doubao-ai-csui',
        math: '.math-inline',
        renderedMarker: 'data-doubao-math-rendered'
    };

    const POLLING_INTERVAL = 800;
    const RENDER_WAIT_TIME = 600;
    const MATHJAX_CDN = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js';
    const KATEX_CSS = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css';
    const CUSTOM_MATHJAX_NAME = 'CustomMathJax';

    // --- State ---
    let isProcessing = false;
    let engineStatus = {
        detected: null, // 'mathjax-v3', 'katex', 'injecting', 'failed'
        initialized: false
    };

    // --- Engine Detection & Injection ---
    /**
     * 只保留支持Shadow DOM的渲染引擎：MathJax v3、KaTeX
     * 直接忽略不兼容Shadow DOM的MathJax v2
     */
    const detectCompatibleEngine = () => {
        // 优先检测KaTeX（自包含渲染，Shadow DOM完美兼容）
        if (window.katex && typeof window.katex.render === 'function') {
            return 'katex';
        }
        // 检测自定义命名的 MathJax v3
        if (window[CUSTOM_MATHJAX_NAME] && typeof window[CUSTOM_MATHJAX_NAME].typesetPromise === 'function') {
            return 'mathjax-v3';
        }
        // 再检测全局 MathJax v3 (如果已经存在)
        if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
            return 'mathjax-v3';
        }
        return null;
    };

    /**
     * 注入兼容Shadow DOM的MathJax v3，使用自定义对象名防止冲突 (增强防CSP拦截版)
     */
    const injectMathJaxV3 = () => {
        return new Promise((resolve, reject) => {
            // 已经在注入中，等待完成
            if (document.querySelector(`script[src="${MATHJAX_CDN}"]`)) {
                const checkReady = setInterval(() => {
                    const mj = window[CUSTOM_MATHJAX_NAME] || window.MathJax;
                    if (mj && mj.typesetPromise) {
                        clearInterval(checkReady);
                        resolve();
                    }
                }, 200);
                return;
            }

            console.log(`[Doubao Math] No compatible engine found. Injecting MathJax v3 as ${CUSTOM_MATHJAX_NAME}...`);
            engineStatus.detected = 'injecting';

            // 预配置自定义命名的 MathJax v3
            window.MathJax = {
                loader: {
                    source: { 'core': MATHJAX_CDN }
                },
                startup: {
                    typeset: false,
                    ready: () => {
                        // 将 MathJax 挂载到自定义名称
                        window[CUSTOM_MATHJAX_NAME] = window.MathJax;
                        console.log(`[Doubao Math] ${CUSTOM_MATHJAX_NAME} initialized for Shadow DOM.`);
                        window[CUSTOM_MATHJAX_NAME].startup.defaultReady();
                    }
                },
                tex: {
                    inlineMath: [['\\(', '\\)']],
                    displayMath: [['\\[', '\\]']],
                    processEscapes: true,
                    processEnvironments: true,
                    autoload: { color: [], vbox: ['color'] }
                },
                options: {
                    skipHtmlTags: ['script', 'noscript', 'style', 'textarea', 'pre'],
                    ignoreHtmlClass: 'tex2jax_ignore',
                    processHtmlClass: 'tex2jax_process',
                    enableEnrichment: false,
                    renderActions: { addMenu: [] }
                }
            };

            const script = document.createElement('script');
            script.src = MATHJAX_CDN;
            script.async = true;
            script.id = 'doubao-mathjax-script';

            const secureScript = document.querySelector('script[nonce]');
            if (secureScript) {
                const nonceValue = secureScript.nonce || secureScript.getAttribute('nonce');
                if (nonceValue) {
                    script.setAttribute('nonce', nonceValue);
                    console.log('[Doubao Math] CSP Nonce attached.');
                }
            }

            script.onload = () => {
                const checkReady = setInterval(() => {
                    const mj = window[CUSTOM_MATHJAX_NAME];
                    if (mj && mj.typesetPromise) {
                        clearInterval(checkReady);
                        engineStatus.detected = 'mathjax-v3';
                        engineStatus.initialized = true;
                        resolve();
                    }
                }, 100);
            };

            script.onerror = () => {
                console.error('[Doubao Math] Failed to inject MathJax v3.');
                engineStatus.detected = 'failed';
                reject();
            };

            // 给原生环境一点加载时间，避免抢跑
            setTimeout(() => {
                if (window.katex || window[CUSTOM_MATHJAX_NAME] || (window.MathJax && window.MathJax.typesetPromise)) {
                    console.log('[Doubao Math] Native engine loaded during wait time, aborting injection.');
                    resolve();
                } else {
                    document.head.appendChild(script);
                }
            }, 800);
        });
    };

    const ensureCompatibleEngine = async () => {
        let engine = detectCompatibleEngine();
        if (engine) {
            engineStatus.detected = engine;
            engineStatus.initialized = true;
            return engine;
        }
        if (engineStatus.detected === 'injecting') {
            return new Promise(resolve => {
                const check = setInterval(() => {
                    if (engineStatus.initialized || engineStatus.detected === 'failed') {
                        clearInterval(check);
                        resolve(engineStatus.detected);
                    }
                }, 200);
            });
        }
        if (engineStatus.detected === 'failed') return null;

        try {
            await injectMathJaxV3();
            return engineStatus.detected;
        } catch (e) {
            return null;
        }
    };

    // --- Core Rendering Logic ---
    const isElementRendered = (el) => {
        if (el.querySelector('.katex')) return true;
        if (el.querySelector('mjx-container') || el.querySelector('mjx-math')) return true;
        return false;
    };

    const isDisplayMath = (latex) => {
        const displayEnvRegex = /^\s*\\begin\{(align|equation|gather|alignat|multline|split|cases|array)/i;
        return displayEnvRegex.test(latex);
    };

    const cleanLatexContent = (content) => {
        let latex = content.trim();
        if (latex.startsWith('(') && latex.endsWith(')') && !latex.startsWith('\\(')) {
            const inner = latex.slice(1, -1).trim();
            if (inner.includes('\\') || inner.includes('_') || inner.includes('^')) {
                return inner;
            }
        }
        if (latex.startsWith('\\(') && latex.endsWith('\\)')) {
            return latex.slice(2, -2).trim();
        }
        if (latex.startsWith('\\[') && latex.endsWith('\\]')) {
            return latex.slice(2, -2).trim();
        }
        return latex;
    };

    const renderWithEngine = async (engine, elements, shadowRoot) => {
        if (engine === 'mathjax-v3') {
            const mj = window[CUSTOM_MATHJAX_NAME] || window.MathJax;
            await mj.typesetPromise(elements);
        } else if (engine === 'katex') {
            // [修复] 动态将 KaTeX CSS 注入到 Shadow DOM 中，防止样式错乱
            if (!shadowRoot.querySelector('#doubao-katex-css')) {
                const existingLink = document.querySelector('link[href*="katex"]');
                const link = document.createElement('link');
                link.id = 'doubao-katex-css';
                link.rel = 'stylesheet';
                link.href = existingLink ? existingLink.href : KATEX_CSS;
                shadowRoot.appendChild(link);
            }

            elements.forEach(el => {
                const latex = cleanLatexContent(el.textContent?.trim() || '');
                const displayMode = isDisplayMath(latex);
                try {
                    // 创建独立容器，避免和 React 之类的水合更新冲突
                    const container = document.createElement('span');
                    window.katex.render(latex, container, {
                        throwOnError: false,
                        displayMode: displayMode,
                        output: 'html' // [修复] 强制只输出 HTML，彻底避免 MathML 导致的“原公式暴露”现象
                    });

                    el.innerHTML = ''; // 清空原有内容
                    el.appendChild(container); // 插入渲染好的节点
                    el.setAttribute(SELECTORS.renderedMarker, 'true');
                } catch (e) {
                    console.error('[Doubao Math] KaTeX render error:', e);
                }
            });
        }
    };

    // --- Main Processing Loop ---
    const processFormulas = async () => {
        if (isProcessing) return;

        const hostElement = document.querySelector(SELECTORS.host);
        if (!hostElement || !hostElement.shadowRoot) return;
        const shadowRoot = hostElement.shadowRoot;

        const allMathEls = shadowRoot.querySelectorAll(SELECTORS.math);
        const elementsToProcess = [];

        allMathEls.forEach(el => {
            const hasMarker = el.hasAttribute(SELECTORS.renderedMarker);
            const rendered = isElementRendered(el);

            if (!hasMarker && !rendered) {
                elementsToProcess.push(el);
            } else if (hasMarker && !rendered) {
                el.removeAttribute(SELECTORS.renderedMarker);
                el.textContent = el.textContent;
                elementsToProcess.push(el);
            }
        });

        if (elementsToProcess.length === 0) return;

        const engine = await ensureCompatibleEngine();
        if (!engine) {
            console.warn('[Doubao Math] No compatible math rendering engine available.');
            return;
        }

        isProcessing = true;

        try {
            const elementsToRender = [];
            if (engine !== 'katex') {
                elementsToProcess.forEach(el => {
                    const rawContent = el.textContent?.trim();
                    if (!rawContent) return;

                    const latex = cleanLatexContent(rawContent);
                    if (isDisplayMath(latex)) {
                        el.innerHTML = `\\[${latex}\\]`;
                    } else {
                        el.innerHTML = `\\(${latex}\\)`;
                    }
                    elementsToRender.push(el);
                });
            } else {
                elementsToRender.push(...elementsToProcess);
            }

            if (elementsToRender.length > 0) {
                await renderWithEngine(engine, elementsToRender, shadowRoot);

                if (engine !== 'katex') {
                    setTimeout(() => {
                        elementsToRender.forEach(el => {
                            if (isElementRendered(el)) {
                                el.setAttribute(SELECTORS.renderedMarker, 'true');
                            }
                        });
                        isProcessing = false;
                    }, RENDER_WAIT_TIME);
                } else {
                    isProcessing = false;
                }
            } else {
                isProcessing = false;
            }

        } catch (error) {
            console.error('[Doubao Math] Processing error:', error);
            isProcessing = false;
        }
    };

    // --- Initialization ---
    const init = () => {
        console.log('[Doubao Math] Shadow DOM Optimized v3.2.0 loaded.');
        setInterval(processFormulas, POLLING_INTERVAL);
        setTimeout(processFormulas, 1500);
        setTimeout(processFormulas, 3000);
    };

    init();
})();