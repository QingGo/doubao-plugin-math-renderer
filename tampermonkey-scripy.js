// ==UserScript==
// @name         Doubao Math Renderer Pro (Shadow DOM Optimized)
// @namespace    https://doubao.com
// @version      3.1.0
// @description  Fix: MathJax v2 Shadow DOM incompatibility. Force use Shadow DOM compatible engines.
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
        // 再检测MathJax v3（原生支持Shadow DOM）
        if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
            return 'mathjax-v3';
        }
        // MathJax v2 直接忽略，不兼容Shadow DOM，不做返回
        return null;
    };

    /**
     * 注入兼容Shadow DOM的MathJax v3
     */
    const injectMathJaxV3 = () => {
        return new Promise((resolve, reject) => {
            // 已经在注入中，等待完成
            if (document.querySelector(`script[src="${MATHJAX_CDN}"]`)) {
                const checkReady = setInterval(() => {
                    if (window.MathJax && window.MathJax.typesetPromise) {
                        clearInterval(checkReady);
                        resolve();
                    }
                }, 200);
                return;
            }

            console.log('[Doubao Math] No Shadow DOM compatible engine found. Injecting MathJax v3...');
            engineStatus.detected = 'injecting';

            // 预配置MathJax v3，优化Shadow DOM渲染
            window.MathJax = {
                tex: {
                    inlineMath: [['\\(', '\\)']],
                    displayMath: [['\\[', '\\]']],
                    processEscapes: true,
                    processEnvironments: true,
                    autoload: {
                        color: [],
                        vbox: ['color']
                    }
                },
                options: {
                    skipHtmlTags: ['script', 'noscript', 'style', 'textarea', 'pre'],
                    ignoreHtmlClass: 'tex2jax_ignore',
                    processHtmlClass: 'tex2jax_process',
                    // 开启Shadow DOM支持
                    enableEnrichment: false,
                    renderActions: {
                        addMenu: []
                    }
                },
                startup: {
                    typeset: false, // 初始加载不渲染全页面，只渲染我们指定的元素
                    pageReady: () => {
                        console.log('[Doubao Math] MathJax v3 initialized for Shadow DOM.');
                    }
                }
            };

            const script = document.createElement('script');
            script.src = MATHJAX_CDN;
            script.async = true;
            script.onload = () => {
                // 等待MathJax完全初始化完成
                const checkReady = setInterval(() => {
                    if (window.MathJax.typesetPromise) {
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
            document.head.appendChild(script);
        });
    };

    /**
     * 确保获取到兼容Shadow DOM的渲染引擎
     */
    const ensureCompatibleEngine = async () => {
        let engine = detectCompatibleEngine();
        if (engine) {
            engineStatus.detected = engine;
            engineStatus.initialized = true;
            return engine;
        }
        // 注入中，等待完成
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

        // 无兼容引擎，注入MathJax v3
        try {
            await injectMathJaxV3();
            return engineStatus.detected;
        } catch (e) {
            return null;
        }
    };

    // --- Core Rendering Logic ---
    /**
     * 检查元素是否已成功渲染，兼容所有支持的引擎
     */
    const isElementRendered = (el) => {
        if (el.querySelector('.katex')) return true; // KaTeX
        if (el.querySelector('mjx-container') || el.querySelector('mjx-math')) return true; // MathJax v3
        return false;
    };

    /**
     * 智能判断是行内公式还是块级公式
     */
    const isDisplayMath = (latex) => {
        const displayEnvRegex = /^\s*\\begin\{(align|equation|gather|alignat|multline|split|cases|array)/i;
        return displayEnvRegex.test(latex);
    };

    /**
     * 清理公式内容，去除冗余括号、多余包裹
     */
    const cleanLatexContent = (content) => {
        let latex = content.trim();
        // 清理豆包误加的普通括号包裹
        if (latex.startsWith('(') && latex.endsWith(')') && !latex.startsWith('\\(')) {
            const inner = latex.slice(1, -1).trim();
            if (inner.includes('\\') || inner.includes('_') || inner.includes('^')) {
                return inner;
            }
        }
        // 清理已有的重复分隔符
        if (latex.startsWith('\\(') && latex.endsWith('\\)')) {
            return latex.slice(2, -2).trim();
        }
        if (latex.startsWith('\\[') && latex.endsWith('\\]')) {
            return latex.slice(2, -2).trim();
        }
        return latex;
    };

    /**
     * 基于引擎执行渲染
     */
    const renderWithEngine = async (engine, elements, shadowRoot) => {
        if (engine === 'mathjax-v3') {
            // MathJax v3 原生支持传入ShadowRoot或元素数组
            await window.MathJax.typesetPromise(elements);
        } else if (engine === 'katex') {
            // KaTeX 逐个渲染，自包含SVG完美兼容Shadow DOM
            elements.forEach(el => {
                const latex = cleanLatexContent(el.textContent?.trim() || '');
                const displayMode = isDisplayMath(latex);
                try {
                    el.innerHTML = ''; // 清空原有内容
                    window.katex.render(latex, el, {
                        throwOnError: false,
                        displayMode: displayMode,
                        output: 'htmlAndMathml' // 兼顾渲染和无障碍
                    });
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

        // 定位豆包Shadow DOM容器
        const hostElement = document.querySelector(SELECTORS.host);
        if (!hostElement || !hostElement.shadowRoot) return;
        const shadowRoot = hostElement.shadowRoot;

        // 筛选需要处理的公式元素
        const allMathEls = shadowRoot.querySelectorAll(SELECTORS.math);
        const elementsToProcess = [];

        allMathEls.forEach(el => {
            const hasMarker = el.hasAttribute(SELECTORS.renderedMarker);
            const rendered = isElementRendered(el);

            if (!hasMarker && !rendered) {
                elementsToProcess.push(el);
            } else if (hasMarker && !rendered) {
                // 标记了但没渲染成功，重置重试
                el.removeAttribute(SELECTORS.renderedMarker);
                el.textContent = el.textContent;
                elementsToProcess.push(el);
            }
        });

        if (elementsToProcess.length === 0) return;

        // 确保有可用的兼容引擎
        const engine = await ensureCompatibleEngine();
        if (!engine) {
            console.warn('[Doubao Math] No compatible math rendering engine available.');
            return;
        }

        isProcessing = true;
        console.log(`[Doubao Math] Processing ${elementsToProcess.length} formulas with ${engine}.`);

        try {
            const elementsToRender = [];
            // 非KaTeX引擎，先处理公式包裹
            if (engine !== 'katex') {
                elementsToProcess.forEach(el => {
                    const rawContent = el.textContent?.trim();
                    if (!rawContent) return;

                    const latex = cleanLatexContent(rawContent);
                    // 智能选择分隔符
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

                // 渲染完成后验证并标记（KaTeX已同步标记，无需等待）
                if (engine !== 'katex') {
                    setTimeout(() => {
                        let successCount = 0;
                        elementsToRender.forEach(el => {
                            if (isElementRendered(el)) {
                                el.setAttribute(SELECTORS.renderedMarker, 'true');
                                successCount++;
                            }
                        });
                        console.log(`[Doubao Math] Successfully rendered ${successCount}/${elementsToRender.length} formulas.`);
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
        console.log('[Doubao Math] Shadow DOM Optimized v3.1.0 loaded.');
        // 启动轮询
        setInterval(processFormulas, POLLING_INTERVAL);
        // 初始执行
        setTimeout(processFormulas, 1500);
        setTimeout(processFormulas, 3000);
    };

    init();
})();