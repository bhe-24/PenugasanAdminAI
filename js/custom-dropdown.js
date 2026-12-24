/* ==========================================================================
   CENDEKIA AKSARA — CUSTOM CODE-DRIVEN DROPDOWN ENHANCER
   Mengubah semua <select> statis & dinamis menjadi dropdown modern berbasis kode
   tanpa merusak validasi HTML5, listener change/input, atau setter .value.
   ========================================================================== */
(function () {
    'use strict';

    if (window.__caCustomDropdownBooted) return;
    window.__caCustomDropdownBooted = true;

    const PATCH_FLAG = '__caDropdownPatched';
    const INSTANCE_MAP = new WeakMap();
    let activePortal = null; // { select, wrap, trigger, panel, listEl, searchEl, optBtns, hiIdx }

    const CHEVRON_SVG = '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7.5L10 12.5L15 7.5"/></svg>';
    const CHECK_SVG = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 10.5L8.2 14.2L15.8 6.5"/></svg>';
    const SEARCH_SVG = '<svg class="ca-dd-search-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="9" r="5.5"/><path d="M13.5 13.5L17 17"/></svg>';

    function shouldEnhance(sel) {
        if (!sel || sel.tagName !== 'SELECT') return false;
        if (sel.multiple) return false;
        if (sel.size && Number(sel.size) > 1) return false;
        if (sel.dataset.nativeSelect === 'true') return false;
        if (sel.classList.contains('swal2-select')) return false;
        return true;
    }

    function patchNativeSelectPrototype() {
        const proto = HTMLSelectElement.prototype;
        if (proto[PATCH_FLAG]) return;
        proto[PATCH_FLAG] = true;

        ['value', 'selectedIndex'].forEach((prop) => {
            const desc = Object.getOwnPropertyDescriptor(proto, prop);
            if (!desc || typeof desc.set !== 'function' || typeof desc.get !== 'function') return;
            Object.defineProperty(proto, prop, {
                configurable: true,
                enumerable: true,
                get() {
                    return desc.get.call(this);
                },
                set(v) {
                    const out = desc.set.call(this, v);
                    syncTrigger(this);
                    if (activePortal && activePortal.select === this) {
                        rebuildPortalList(activePortal.searchEl ? activePortal.searchEl.value : '');
                    }
                    return out;
                }
            });
        });
    }

    function getSelectedText(sel) {
        const opt = sel.options[sel.selectedIndex];
        if (!opt) return '';
        return String(opt.textContent || opt.label || '').trim();
    }

    function syncTrigger(sel) {
        const inst = INSTANCE_MAP.get(sel);
        if (!inst) return;
        const { wrap, trigger, labelEl } = inst;

        const isHidden = sel.classList.contains('fm-hidden') || sel.classList.contains('pub-hidden') || sel.hidden;
        wrap.style.display = isHidden ? 'none' : '';

        const disabled = Boolean(sel.disabled);
        trigger.disabled = disabled;
        wrap.classList.toggle('is-disabled', disabled);

        const txt = getSelectedText(sel);
        const curOpt = sel.options[sel.selectedIndex];
        const isPlaceholder = !curOpt || (curOpt.value === '' && sel.selectedIndex === 0);
        labelEl.textContent = txt || sel.dataset.placeholder || 'Pilih opsi...';
        labelEl.classList.toggle('is-placeholder', isPlaceholder);
        trigger.title = txt;
    }

    function closePortal(returnFocus = false) {
        if (!activePortal) return;
        const { wrap, trigger, panel } = activePortal;
        wrap.classList.remove('is-open');
        trigger.setAttribute('aria-expanded', 'false');
        panel.classList.remove('is-visible');
        const oldPanel = panel;
        setTimeout(() => {
            if (oldPanel.parentNode) oldPanel.parentNode.removeChild(oldPanel);
        }, 140);
        const toFocus = returnFocus ? trigger : null;
        activePortal = null;
        if (toFocus && !toFocus.disabled) {
            try { toFocus.focus({ preventScroll: true }); } catch (_) {}
        }
    }

    function positionPortal() {
        if (!activePortal) return;
        const { trigger, panel } = activePortal;
        const rect = trigger.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;

        const width = Math.min(vw - 24, Math.max(rect.width, 180));
        let left = rect.left;
        if (left + width > vw - 12) left = vw - 12 - width;
        if (left < 12) left = 12;

        panel.style.width = `${width}px`;
        panel.style.left = `${left}px`;

        const spaceBelow = vh - rect.bottom - 12;
        const spaceAbove = rect.top - 12;
        const panelH = Math.min(panel.scrollHeight || 260, 340);
        const openAbove = spaceBelow < Math.min(panelH, 200) && spaceAbove > spaceBelow;

        panel.classList.toggle('is-above', openAbove);
        if (openAbove) {
            const top = Math.max(12, rect.top - 6 - Math.min(panelH, spaceAbove));
            panel.style.top = `${top}px`;
            panel.style.maxHeight = `${Math.max(140, spaceAbove - 6)}px`;
        } else {
            const top = rect.bottom + 6;
            panel.style.top = `${top}px`;
            panel.style.maxHeight = `${Math.max(140, spaceBelow - 6)}px`;
        }
    }

    function selectNativeOption(sel, index) {
        if (index < 0 || index >= sel.options.length) return;
        const opt = sel.options[index];
        if (opt.disabled) return;
        const changed = sel.selectedIndex !== index;
        sel.selectedIndex = index;
        syncTrigger(sel);
        closePortal(true);
        if (changed) {
            sel.dispatchEvent(new Event('input', { bubbles: true }));
            sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    function updateHighlight(idx) {
        if (!activePortal) return;
        const btns = activePortal.optBtns.filter(b => !b.disabled);
        if (!btns.length) return;
        const clamped = ((idx % btns.length) + btns.length) % btns.length;
        activePortal.hiIdx = clamped;
        btns.forEach((b, i) => b.classList.toggle('is-highlighted', i === clamped));
        btns[clamped].scrollIntoView({ block: 'nearest' });
    }

    function rebuildPortalList(filterText = '') {
        if (!activePortal) return;
        const { select, listEl } = activePortal;
        const q = String(filterText || '').trim().toLowerCase();
        listEl.innerHTML = '';
        activePortal.optBtns = [];
        activePortal.hiIdx = -1;

        let shown = 0;
        let activeBtnPos = -1;
        let globalIdx = 0;

        const appendOption = (opt, idx) => {
            const text = String(opt.textContent || opt.label || '').trim();
            if (q && !text.toLowerCase().includes(q)) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ca-dd-opt';
            btn.setAttribute('role', 'option');
            btn.disabled = Boolean(opt.disabled);
            const isSel = idx === select.selectedIndex;
            if (isSel) {
                btn.classList.add('is-selected');
                btn.setAttribute('aria-selected', 'true');
            }
            const span = document.createElement('span');
            span.className = 'ca-dd-opt-text';
            span.textContent = text;
            btn.appendChild(span);
            if (isSel) {
                const chk = document.createElement('span');
                chk.className = 'ca-dd-check';
                chk.innerHTML = CHECK_SVG;
                btn.appendChild(chk);
            }
            btn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                selectNativeOption(select, idx);
            });
            listEl.appendChild(btn);
            if (!btn.disabled) {
                if (isSel) activeBtnPos = activePortal.optBtns.filter(b => !b.disabled).length;
            }
            activePortal.optBtns.push(btn);
            shown++;
        };

        for (const child of Array.from(select.children)) {
            if (child.tagName === 'OPTGROUP') {
                const opts = Array.from(child.children).filter(c => c.tagName === 'OPTION');
                const matched = opts.filter(o => !q || String(o.textContent || '').toLowerCase().includes(q));
                if (matched.length) {
                    const grp = document.createElement('div');
                    grp.className = 'ca-dd-group';
                    grp.textContent = child.label || '';
                    listEl.appendChild(grp);
                }
                for (const o of opts) {
                    appendOption(o, globalIdx++);
                }
            } else if (child.tagName === 'OPTION') {
                appendOption(child, globalIdx++);
            }
        }

        if (shown === 0) {
            const empty = document.createElement('div');
            empty.className = 'ca-dd-empty';
            empty.textContent = q ? 'Tidak ada pilihan yang cocok.' : 'Belum ada pilihan tersedia.';
            listEl.appendChild(empty);
        } else if (activeBtnPos >= 0 && !q) {
            activePortal.hiIdx = activeBtnPos;
            const enabled = activePortal.optBtns.filter(b => !b.disabled);
            if (enabled[activeBtnPos]) {
                enabled[activeBtnPos].classList.add('is-highlighted');
                requestAnimationFrame(() => enabled[activeBtnPos]?.scrollIntoView({ block: 'nearest' }));
            }
        }
        positionPortal();
    }

    function openPortal(sel) {
        const inst = INSTANCE_MAP.get(sel);
        if (!inst || sel.disabled) return;
        if (activePortal && activePortal.select === sel) {
            closePortal(true);
            return;
        }
        closePortal(false);

        const panel = document.createElement('div');
        panel.className = 'ca-dd-panel';
        panel.setAttribute('role', 'listbox');

        let searchEl = null;
        if (sel.options.length > 8) {
            const sw = document.createElement('div');
            sw.className = 'ca-dd-search-wrap';
            sw.innerHTML = SEARCH_SVG;
            searchEl = document.createElement('input');
            searchEl.type = 'text';
            searchEl.className = 'ca-dd-search';
            searchEl.placeholder = 'Cari pilihan...';
            searchEl.setAttribute('autocomplete', 'off');
            searchEl.addEventListener('input', () => rebuildPortalList(searchEl.value));
            searchEl.addEventListener('keydown', handlePortalKeydown);
            sw.appendChild(searchEl);
            panel.appendChild(sw);
        }

        const listEl = document.createElement('div');
        listEl.className = 'ca-dd-list';
        panel.appendChild(listEl);

        document.body.appendChild(panel);
        inst.wrap.classList.add('is-open');
        inst.trigger.setAttribute('aria-expanded', 'true');

        activePortal = {
            select: sel,
            wrap: inst.wrap,
            trigger: inst.trigger,
            panel,
            listEl,
            searchEl,
            optBtns: [],
            hiIdx: -1
        };

        rebuildPortalList('');
        requestAnimationFrame(() => {
            panel.classList.add('is-visible');
            if (searchEl) {
                try { searchEl.focus({ preventScroll: true }); } catch (_) {}
            }
        });
    }

    function handlePortalKeydown(ev) {
        if (!activePortal) return;
        if (ev.key === 'Escape') {
            ev.preventDefault();
            closePortal(true);
        } else if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            updateHighlight(activePortal.hiIdx + 1);
        } else if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            updateHighlight(activePortal.hiIdx - 1);
        } else if (ev.key === 'Enter') {
            const enabled = activePortal.optBtns.filter(b => !b.disabled);
            if (activePortal.hiIdx >= 0 && enabled[activePortal.hiIdx]) {
                ev.preventDefault();
                enabled[activePortal.hiIdx].click();
            }
        }
    }

    function enhanceSelect(sel) {
        if (!shouldEnhance(sel)) return;
        if (INSTANCE_MAP.has(sel)) {
            syncTrigger(sel);
            return;
        }
        if (!sel.parentNode) return;

        const wrap = document.createElement('div');
        wrap.className = 'ca-dd';
        if (sel.classList.contains('fm-filter-select')) wrap.classList.add('fm-filter-select');
        if (sel.style.width && sel.style.width !== '100%') {
            wrap.style.width = sel.style.width;
        }
        if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'ca-dd-trigger';
        trigger.setAttribute('aria-haspopup', 'listbox');
        trigger.setAttribute('aria-expanded', 'false');

        const labelEl = document.createElement('span');
        labelEl.className = 'ca-dd-label';
        const chevEl = document.createElement('span');
        chevEl.className = 'ca-dd-chevron';
        chevEl.innerHTML = CHEVRON_SVG;

        trigger.appendChild(labelEl);
        trigger.appendChild(chevEl);

        sel.parentNode.insertBefore(wrap, sel);
        wrap.appendChild(trigger);
        wrap.appendChild(sel);
        sel.classList.add('ca-dd-native-hidden');
        sel.setAttribute('tabindex', '-1');

        INSTANCE_MAP.set(sel, { wrap, trigger, labelEl });
        syncTrigger(sel);

        trigger.addEventListener('click', (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            openPortal(sel);
        });
        trigger.addEventListener('keydown', (ev) => {
            if (activePortal && activePortal.select === sel) {
                handlePortalKeydown(ev);
                return;
            }
            if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                openPortal(sel);
            }
        });

        sel.addEventListener('change', () => syncTrigger(sel));
        sel.addEventListener('invalid', () => {
            trigger.style.borderColor = '#dc2626';
            trigger.style.boxShadow = '0 0 0 3px rgba(220,38,38,0.14)';
            setTimeout(() => {
                trigger.style.borderColor = '';
                trigger.style.boxShadow = '';
            }, 2200);
        });
    }

    function initCustomDropdowns(root = document) {
        patchNativeSelectPrototype();
        if (!root || !root.querySelectorAll) return;
        root.querySelectorAll('select').forEach(enhanceSelect);
    }

    function refreshCustomDropdown(sel) {
        if (!sel) return;
        if (!INSTANCE_MAP.has(sel)) {
            enhanceSelect(sel);
            return;
        }
        syncTrigger(sel);
        if (activePortal && activePortal.select === sel) {
            rebuildPortalList(activePortal.searchEl ? activePortal.searchEl.value : '');
        }
    }

    function startObserver() {
        if (!document.body || typeof MutationObserver === 'undefined') return;
        const obs = new MutationObserver((mutations) => {
            const toSync = new Set();
            for (const m of mutations) {
                if (m.type === 'childList') {
                    if (m.target && m.target.tagName === 'SELECT') {
                        toSync.add(m.target);
                    }
                    m.addedNodes.forEach((node) => {
                        if (node.nodeType !== 1) return;
                        if (node.tagName === 'SELECT') {
                            enhanceSelect(node);
                        } else if (node.tagName === 'OPTION' || node.tagName === 'OPTGROUP') {
                            const parentSel = node.closest && node.closest('select');
                            if (parentSel) toSync.add(parentSel);
                        } else if (node.querySelectorAll) {
                            node.querySelectorAll('select').forEach(enhanceSelect);
                        }
                    });
                } else if (m.type === 'attributes' && m.target && m.target.tagName === 'SELECT') {
                    toSync.add(m.target);
                }
            }
            toSync.forEach(refreshCustomDropdown);
        });
        obs.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['disabled', 'class', 'hidden']
        });
    }

    document.addEventListener('click', (ev) => {
        if (!activePortal) return;
        if (activePortal.panel.contains(ev.target) || activePortal.trigger.contains(ev.target)) return;
        closePortal(false);
    });
    window.addEventListener('resize', () => {
        if (activePortal) positionPortal();
    });
    window.addEventListener('scroll', (ev) => {
        if (!activePortal) return;
        if (activePortal.panel.contains(ev.target)) return;
        positionPortal();
    }, true);

    window.initCustomDropdowns = initCustomDropdowns;
    window.refreshCustomDropdown = refreshCustomDropdown;

    const boot = () => {
        initCustomDropdowns(document);
        startObserver();
    };
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
