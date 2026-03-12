// ==UserScript==
// @name         Doubao Math Renderer (Universal)
// @namespace    https://doubao.com
// @version      2.1.0
// @description  Fix: Add rendering confirmation and retry mechanism for race conditions.
// @author       QingGo
// @match        *://*/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

/**
 * Doubao Math Formula Auto-Renderer v2.1.0
 * Fix: Implements a "process first, verify later" strategy to combat race conditions.
 */
(function() {
    'use strict';

    // --- Configuration Constants ---
    const SELECTORS = {
        host: 'doubao-ai-csui',
        math: '.math-inline',
        renderedMarker: 'data-doubao-math-rendered'
    };

    const POLLING_INTERVAL = 800; // ms
    const RENDER_WAIT_TIME = 600; // ms: Wait time for MathJax to do its job

    // --- State Management ---
    let isProcessing = false;

    /**
     * Waits for MathJax to be fully loaded.
     * @returns {Promise<boolean>}
     */
    const waitForMathJax = () => {
        return new Promise((resolve) => {
            const checkReady = () => {
                if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
                    resolve(true);
                } else {
                    setTimeout(checkReady, 200);
                }
            };
            checkReady();
        });
    };

    /**
     * Checks if an element has been successfully rendered by MathJax.
     * @param {HTMLElement} el
     * @returns {boolean}
     */
    const isElementRendered = (el) => {
        return !!(el.querySelector('mjx-container') || el.querySelector('mjx-math'));
    };

    /**
     * Core logic with Retry Mechanism.
     */
    const processFormulas = async () => {
        if (isProcessing) return;

        // 1. Locate Host
        const hostElement = document.querySelector(SELECTORS.host);
        if (!hostElement || !hostElement.shadowRoot) return;
        const shadowRoot = hostElement.shadowRoot;

        // 2. Find candidates:
        //    A. Elements never touched (no marker)
        //    B. Elements marked but mysteriously not rendered (Retry candidates)
        const allMathEls = shadowRoot.querySelectorAll(SELECTORS.math);
        const elementsToProcess = [];

        allMathEls.forEach(el => {
            const hasMarker = el.hasAttribute(SELECTORS.renderedMarker);
            const isRendered = isElementRendered(el);

            if (!hasMarker && !isRendered) {
                // Case A: Fresh meat
                elementsToProcess.push(el);
            } else if (hasMarker && !isRendered) {
                // Case B: Marked but failed! Retry it.
                console.warn(`[Doubao Math] Retrying formula marked as rendered but failed.`);
                el.removeAttribute(SELECTORS.renderedMarker); // Reset state
                // Clean up the failed HTML (restore raw text)
                el.textContent = el.textContent; // This strips HTML tags if any
                elementsToProcess.push(el);
            }
        });

        if (elementsToProcess.length === 0) return;

        isProcessing = true;
        console.log(`[Doubao Math] Processing ${elementsToProcess.length} formulas (${allMathEls.length} total found).`);

        try {
            await waitForMathJax();

            // 3. Prepare LaTeX
            elementsToProcess.forEach(el => {
                const latex = el.textContent?.trim();
                if (latex) {
                    // Only wrap if not already wrapped (defensive)
                    if (!latex.startsWith('\\(')) {
                        el.innerHTML = `\\(${latex}\\)`;
                    }
                }
            });

            // 4. Trigger Rendering
            await window.MathJax.typesetPromise(elementsToProcess);

            // 5. Critical Fix: Wait, then Verify, then Mark
            // We don't mark immediately. We give MathJax time, then check.
            setTimeout(() => {
                let successCount = 0;
                elementsToProcess.forEach(el => {
                    if (isElementRendered(el)) {
                        el.setAttribute(SELECTORS.renderedMarker, 'true');
                        successCount++;
                    } else {
                        // If still not rendered, we do nothing, so the next loop will retry
                        console.warn(`[Doubao Math] Formula still not rendered, will retry in next cycle.`);
                    }
                });
                console.log(`[Doubao Math] Verified ${successCount}/${elementsToProcess.length} formulas rendered.`);
                isProcessing = false;
            }, RENDER_WAIT_TIME);

        } catch (error) {
            console.error('[Doubao Math] Critical error during processing:', error);
            isProcessing = false;
        }
    };

    /**
     * Initializer
     */
    const init = () => {
        console.log('[Doubao Math] Universal Renderer v2.1 (with Retry) loaded.');
        setInterval(processFormulas, POLLING_INTERVAL);
        setTimeout(processFormulas, 1500);
    };

    init();
})();