(() => {
	if (window === window.top || window.parent !== window.top) return;
	const chat = window.parent;
	const BLOOM = '#3a8aa6';
	const RED = '#e5342b';
	const NEAR = 10;

	let on = false;
	let over = null;
	let chosen = null;
	let inner = [];
	let path = '';
	let host, box, tag;
	let drawing = false;

	const say = (type, more) => chat.postMessage({ carcosa: type, ...more }, '*');
	const here = () => say('here', { path: location.pathname + location.search + location.hash, title: document.title.slice(0, 200) });

	function setUp() {
		if (host?.isConnected) return;
		host = document.createElement('carcosa-mark');
		host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
		const root = host.attachShadow({ mode: 'closed' });
		root.innerHTML = `<style>
			div { position: fixed; box-sizing: border-box; border-radius: 3px; outline: 2px solid ${BLOOM}; background: color-mix(in srgb, ${BLOOM} 12%, transparent) }
			div.set { outline-color: ${RED}; background: none }
			span { position: fixed; max-width: 90vw; overflow: hidden; padding: 2px 6px; border-radius: 4px; background: ${BLOOM}; color: #fff; font: 11px/16px ui-monospace, Menlo, monospace; text-overflow: ellipsis; white-space: nowrap }
			[hidden] { display: none }
		</style><div hidden></div><span hidden></span>`;
		[box, tag] = [root.querySelector('div'), root.querySelector('span')];
		document.documentElement.append(host);
	}

	function draw() {
		drawing = on || Boolean(chosen);
		if (!drawing) return void host?.remove();
		requestAnimationFrame(draw);
		setUp();
		if (chosen && !chosen.isConnected) {
			try {
				chosen = path ? document.querySelector(path) : null;
			} catch {
				chosen = null;
			}
			inner = [];
			told();
		}
		const at = chosen ?? (over?.isConnected ? over : null);
		box.hidden = !at;
		tag.hidden = !at || Boolean(chosen);
		if (!at) return;
		const { left, top, width, height } = at.getBoundingClientRect();
		box.className = chosen ? 'set' : '';
		box.style.cssText = `left:${left - 2}px;top:${top - 2}px;width:${width + 4}px;height:${height + 4}px`;
		tag.textContent = `${nameOf(at)}  ${Math.round(width)} × ${Math.round(height)}`;
		tag.style.cssText = `left:${Math.max(4, left - 2)}px;top:${top > 26 ? top - 24 : Math.min(innerHeight - 24, top + height + 6)}px`;
	}

	const classesOf = (el) => [...el.classList].filter((name) => !/^svelte-|^css-|^sc-|[:[\]/]/.test(name));
	const nameOf = (el) => el.localName + (el.id ? `#${el.id}` : classesOf(el).slice(0, 2).map((name) => `.${name}`).join(''));
	const parentOf = (el) => el.parentElement ?? el.getRootNode().host ?? null;
	const canGoUp = (el) => Boolean(el && parentOf(el) && parentOf(el) !== document.documentElement);

	const told = () => say('chosen', chosen ? { name: nameOf(chosen).slice(0, 80), text: wordsOf(chosen).slice(0, 80), up: canGoUp(chosen), down: inner.length > 0 } : { name: '' });

	function choose(el) {
		chosen = el;
		path = el ? selectorOf(el) : '';
		told();
	}

	function at({ clientX: x, clientY: y }) {
		let el = document.elementFromPoint(x, y);
		while (el?.shadowRoot) {
			const deeper = el.shadowRoot.elementFromPoint(x, y);
			if (!deeper || deeper === el) break;
			el = deeper;
		}
		return el === document.documentElement || el === host ? document.body : el;
	}

	let pressed = null;
	const heard = {
		pointermove(event) {
			if (event.pointerType !== 'touch') over = at(event);
		},
		pointerdown(event) {
			pressed = { x: event.clientX, y: event.clientY };
			if (event.pointerType === 'touch') over = at(event);
		},
		pointerup(event) {
			if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > NEAR) return;
			pressed = null;
			const el = at(event);
			if (!el) return;
			inner = [];
			choose(el);
			setTimeout(() => (on = false), 350);
		},
		pointercancel() {
			pressed = over = null;
		},
		pointerleave: () => (over = null),
		click: () => {},
		dblclick: () => {},
		auxclick: () => {},
		contextmenu: () => {},
		submit: () => {},
		mousedown: () => {},
		mouseup: () => {}
	};
	for (const [type, act] of Object.entries(heard))
		addEventListener(
			type,
			(event) => {
				if (!on) return;
				event.stopImmediatePropagation();
				if (!type.startsWith('pointer')) event.preventDefault();
				act(event);
			},
			{ capture: true, passive: false }
		);
	addEventListener('keydown', (event) => event.key === 'Escape' && (on || chosen) && (event.stopImmediatePropagation(), say('escape')), true);

	const wordsOf = (el) => (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();

	function selectorOf(el) {
		const parts = [];
		const only = () => {
			try {
				return document.querySelectorAll(parts.join(' > ')).length === 1;
			} catch {
				return false;
			}
		};
		for (let now = el; now && now !== document.documentElement; now = now.parentElement) {
			if (now.id && document.querySelectorAll(`#${CSS.escape(now.id)}`).length === 1) {
				parts.unshift(`#${CSS.escape(now.id)}`);
				break;
			}
			let part = now.localName + classesOf(now).slice(0, 2).map((name) => `.${CSS.escape(name)}`).join('');
			const same = [...(now.parentElement?.children ?? [])].filter((other) => other.localName === now.localName);
			if (same.length > 1) part += `:nth-of-type(${same.indexOf(now) + 1})`;
			parts.unshift(part);
			if (only()) break;
		}
		return parts.join(' > ');
	}

	function sourceOf(el) {
		const found = { file: '', component: '' };
		for (let now = el; now && !(found.file && found.component); now = parentOf(now)) {
			const svelte = now.__svelte_meta?.loc;
			const astro = now.dataset?.astroSourceFile;
			const vue = now.__vueParentComponent?.type;
			const key = Object.keys(now).find((name) => name.startsWith('__reactFiber$'));
			const near = now === el ? '' : ` (around it, at ${nameOf(now)})`;
			if (!found.file) {
				if (svelte?.file) found.file = `${svelte.file}:${svelte.line}${near}`;
				else if (astro) found.file = `${astro}:${now.dataset.astroSourceLoc ?? ''}${near}`;
				else if (vue?.__file) found.file = vue.__file;
			}
			if (vue && !found.component) found.component = vue.name ?? vue.__name ?? '';
			for (let fiber = key && now[key]; fiber; fiber = fiber.return) {
				const from = fiber._debugSource;
				if (from && !found.file) found.file = `${from.fileName}:${from.lineNumber}`;
				const name = typeof fiber.type === 'function' && (fiber.type.displayName ?? fiber.type.name);
				if (name && !found.component) found.component = name;
				if (found.component && (found.file || !from)) break;
			}
			if (key) break;
		}
		return found;
	}

	const STYLES = ['display', 'position', 'width', 'height', 'margin', 'padding', 'gap', 'flex-direction', 'justify-content', 'align-items', 'grid-template-columns', 'color', 'background-color', 'background-image', 'border', 'border-radius', 'box-shadow', 'opacity', 'transform', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'z-index', 'overflow'];
	const DULL = /^(none|normal|auto|static|0px|0|visible|start|0px none .*|rgba\(0, 0, 0, 0\)|repeat|1)$/;
	const stylesOf = (el) => {
		const style = getComputedStyle(el);
		return STYLES.map((name) => [name, style.getPropertyValue(name).slice(0, 200)]).filter(([, value]) => value && !DULL.test(value));
	};

	function about(el) {
		const { left, top, width, height } = el.getBoundingClientRect();
		const around = [];
		for (let now = parentOf(el); now && now !== document.documentElement && around.length < 5; now = parentOf(now)) around.unshift(nameOf(now));
		return {
			name: nameOf(el),
			text: wordsOf(el).slice(0, 300),
			selector: selectorOf(el),
			...sourceOf(el),
			around: around.join(' > '),
			box: [left, top, width, height].map(Math.round),
			window: [innerWidth, innerHeight],
			scrolled: Math.round(scrollY),
			styles: stylesOf(el),
			html: el.outerHTML.slice(0, 1800),
			path: location.pathname + location.search + location.hash,
			title: document.title.slice(0, 200)
		};
	}

	const MOST = 2_000_000;
	const LIMIT = 60;

	function loader() {
		const known = new Map();
		return (url) => {
			if (url.startsWith('data:')) return Promise.resolve(url);
			if (!/^(https?|blob):/.test(url) || (!known.has(url) && known.size >= LIMIT)) return Promise.resolve(null);
			if (!known.has(url))
				known.set(
					url,
					fetch(url, { signal: AbortSignal.timeout(3000) })
						.then(async (response) => {
							const blob = response.ok && (await response.blob());
							if (!blob || blob.size > MOST) return null;
							return new Promise((done) => {
								const reader = new FileReader();
								reader.onload = () => done(reader.result);
								reader.onerror = () => done(null);
								reader.readAsDataURL(blob);
							});
						})
						.catch(() => null)
				);
			return known.get(url);
		};
	}

	function rulesIn(sheet, base) {
		let rules;
		try {
			rules = [...sheet.cssRules];
		} catch {
			return [];
		}
		const from = sheet.href ?? base;
		return rules.flatMap((rule) => {
			if (rule instanceof CSSImportRule) return rule.styleSheet && matchMedia(rule.media.mediaText || 'all').matches ? rulesIn(rule.styleSheet, from) : [];
			if (rule instanceof CSSMediaRule) return matchMedia(rule.media.mediaText).matches ? rulesIn(rule, from) : [];
			if (rule instanceof CSSStyleRule || !rule.cssRules || rule instanceof CSSKeyframesRule) return rule instanceof CSSKeyframesRule ? [] : [{ text: rule.cssText, from }];
			const inside = rulesIn(rule, from);
			return [{ text: rule.cssText.slice(0, rule.cssText.indexOf('{') + 1), from }, ...inside, { text: '}', from }];
		});
	}

	async function withFiles(text, from, fetched) {
		const urls = [...new Set([...text.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/g)].map(([whole, a, b, c]) => JSON.stringify([whole, a ?? b ?? c])))].map((one) => JSON.parse(one));
		for (const [whole, url] of urls) {
			if (url.startsWith('#')) continue;
			const data = URL.canParse(url, from) ? await fetched(new URL(url, from).href) : null;
			text = text.replaceAll(whole, data ? `url("${data}")` : 'none');
		}
		return text;
	}

	async function picture(el) {
		const [width, height] = [innerWidth, innerHeight];
		const root = document.documentElement;
		const fetched = loader();
		const mark = el.getBoundingClientRect();
		const copy = root.cloneNode(true);
		const [all, copies] = [[...root.querySelectorAll('*')], [...copy.querySelectorAll('*')]];
		const jobs = [];

		all.forEach((from, i) => {
			const to = copies[i];
			if (from.localName === 'carcosa-mark' || /^(script|noscript|link|meta|style|template|title|base)$/.test(from.localName)) return to.remove();
			const { width, height } = from.getBoundingClientRect();
			const size = `width:${width}px;height:${height}px;`;
			if (from.localName === 'canvas') {
				const img = document.createElement('img');
				img.style.cssText = `${to.style.cssText};${size}`;
				img.className = from.className;
				try {
					img.src = from.toDataURL();
				} catch {}
				to.replaceWith(img);
			} else if (from.localName === 'img') {
				to.removeAttribute('srcset');
				to.removeAttribute('loading');
				to.style.cssText += `;${size}`;
				jobs.push(fetched(from.currentSrc || from.src).then((data) => (data ? to.setAttribute('src', data) : to.removeAttribute('src'))));
			} else if (from.localName === 'source') to.remove();
			else if (/^(video|audio|iframe|object|embed)$/.test(from.localName)) {
				const div = document.createElement('div');
				div.className = from.className;
				div.style.cssText = `display:inline-block;background:#8883;${size}`;
				to.replaceWith(div);
			} else if (from.localName === 'input') {
				to.setAttribute('value', /^(password|file)$/.test(from.type) ? '' : from.value);
				to.toggleAttribute('checked', from.checked);
			} else if (from.localName === 'textarea') to.textContent = from.value;
			else if (from.localName === 'option') to.toggleAttribute('selected', from.selected);
			if (from.localName === 'a' && from.href) {
				const { color, textDecorationLine, textDecorationColor, textDecorationStyle } = getComputedStyle(from);
				Object.assign(to.style, { color, textDecorationLine, textDecorationColor, textDecorationStyle });
			}
			if (from !== document.body && (from.scrollTop || from.scrollLeft)) for (const child of to.children) child.style.translate = `${-from.scrollLeft}px ${-from.scrollTop}px`;
		});
		for (const motion of document.getAnimations()) {
			const { target, pseudoElement } = motion.effect ?? {};
			const to = !pseudoElement && copies[all.indexOf(target)];
			if (!to) continue;
			const now = getComputedStyle(target);
			for (const name of ['opacity', 'transform', 'translate', 'scale', 'rotate', 'filter', 'clip-path']) to.style.setProperty(name, now.getPropertyValue(name), 'important');
		}
		for (const to of [copy, ...copy.querySelectorAll('*')])
			for (const { name } of [...to.attributes])
				if (!/^[a-z_][\w.-]*$/i.test(name) || /^on/i.test(name)) to.removeAttribute(name);

		const sheets = [...document.styleSheets, ...document.adoptedStyleSheets].filter((sheet) => !sheet.disabled && matchMedia(sheet.media?.mediaText || 'all').matches);
		const rules = await Promise.all(sheets.flatMap((sheet) => rulesIn(sheet, document.baseURI)).map(({ text, from }) => withFiles(text, from, fetched)));
		const inline = [copy, ...copy.querySelectorAll('[style]')].filter((to) => to.getAttribute('style')?.includes('url('));
		await Promise.all([...jobs, ...inline.map(async (to) => to.setAttribute('style', await withFiles(to.getAttribute('style'), document.baseURI, fetched)))]);

		const own = getComputedStyle(root);
		const dark = /dark/.test(own.colorScheme) && (!/light/.test(own.colorScheme) || matchMedia('(prefers-color-scheme: dark)').matches);
		const style = document.createElement('style');
		style.textContent = `${rules.join('\n')}
			*, ::before, ::after { animation: none !important; transition: none !important; caret-color: transparent !important }
			:root, html { color-scheme: ${dark ? 'dark' : 'light'} !important }`;
		copy.prepend(style);
		copy.style.cssText += `;position:absolute;box-sizing:border-box;width:${root.clientWidth}px;height:${own.height};left:${-scrollX}px;top:${-scrollY}px;margin:0;overflow:visible`;

		const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		for (const { name, value } of copy.attributes) if (name !== 'style') svg.setAttribute(name, value);
		for (const [name, value] of Object.entries({ width, height, viewBox: `0 0 ${width} ${height}`, style: `font-size:${own.fontSize};background:none;display:block` })) svg.setAttribute(name, value);
		const inside = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
		for (const [name, value] of Object.entries({ width, height, x: 0, y: 0 })) inside.setAttribute(name, value);
		inside.append(copy);
		svg.append(inside);
		const text = new XMLSerializer().serializeToString(svg).replace(/[\0-\x08\x0b\x0c\x0e-\x1f]/g, '');

		const img = new Image();
		img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
		await img.decode();
		const scale = Math.min(2, Math.max(1, devicePixelRatio), Math.max(1, 1600 / width));
		const canvas = document.createElement('canvas');
		[canvas.width, canvas.height] = [width, height].map((size) => Math.round(size * scale));
		const pen = canvas.getContext('2d');
		pen.scale(scale, scale);
		const clear = /^(transparent|rgba\(0, 0, 0, 0\))$/;
		const ground = [own, getComputedStyle(document.body)].map(({ backgroundColor }) => backgroundColor).find((color) => !clear.test(color));
		pen.fillStyle = dark ? '#121212' : '#fff';
		pen.fillRect(0, 0, width, height);
		pen.fillStyle = ground ?? pen.fillStyle;
		pen.fillRect(0, 0, width, height);
		pen.drawImage(img, 0, 0, width, height);
		if (/^((?!chrome).)*safari/i.test(navigator.userAgent)) {
			await new Promise((done) => setTimeout(done, 150));
			pen.drawImage(img, 0, 0, width, height);
		}
		pen.lineWidth = 3;
		pen.strokeStyle = RED;
		pen.strokeRect(mark.left - 3, mark.top - 3, mark.width + 6, mark.height + 6);
		const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
		return blob?.arrayBuffer() ?? null;
	}

	const asked = {
		choose() {
			on = true;
			over = chosen = null;
			inner = [];
			path = '';
			if (!drawing) draw();
		},
		stop() {
			on = false;
			over = chosen = null;
		},
		up() {
			if (!canGoUp(chosen)) return;
			inner.push(chosen);
			choose(parentOf(chosen));
		},
		down() {
			if (inner.length) choose(inner.pop());
		},
		async take({ id }) {
			if (!chosen) return say('taken', { id });
			const found = about(chosen);
			const image = await picture(chosen).catch((cause) => (console.warn('[carcosa] No picture:', cause), null));
			chat.postMessage({ carcosa: 'taken', id, about: found, image }, '*', image ? [image] : []);
		},
		hello: here
	};
	addEventListener('message', ({ source, data }) => {
		if (source === chat && typeof data?.carcosa === 'string' && Object.hasOwn(asked, data.carcosa)) asked[data.carcosa](data);
	});
	here();
	addEventListener('load', here);
	for (const name of ['pushState', 'replaceState']) {
		const before = history[name];
		history[name] = function (...args) {
			before.apply(this, args);
			here();
		};
	}
	addEventListener('popstate', here);
	addEventListener('hashchange', here);
})();
