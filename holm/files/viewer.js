/**
 * Files preview coordinator. Every format uses the same self-hosted File Viewer
 * registry and toolbar. Unsupported/failed previews get an explicit download
 * fallback; no format silently returns to PhotoSwipe, SheetJS or old code views.
 */
class FileboxViewer {
    constructor() {
        this.state = null;
        this.session = null;
        this.fileViewerController = null;
        this.fileViewerRequest = null;
    }

    init(state) {
        this.state = state;
    }

    emitAfterEntryAnimation(el) {
        let fired = false;
        const fire = () => {
            if (fired) return;
            fired = true;
            if (typeof this.onShown === 'function') this.onShown();
        };
        if (el) el.addEventListener('animationend', fire, { once: true });
        setTimeout(fire, 300);
    }

    open(file) {
        this.teardown();
        const session = this.session = {};
        window.WDPageTitle?.file(file.name);
        recordOpenNow(file.id);
        $('fbViewerTitle').textContent = file.name;
        $('fbViewerMeta').textContent = formatBytes(file.size) + ' · ' + formatRelativeDate(file.updatedAt);
        $('fbViewerDownload').onclick = () => {
            window.location.href = fileboxStorage.fileUrl(file.id, true);
        };
        this.syncUrlWithId(file.id);
        openModal('fbViewer');
        this.emitAfterEntryAnimation($('fbViewer').querySelector('.fb-modal-content'));
        const body = $('fbViewerBody');
        const loading = document.createElement('div');
        loading.className = 'fb-viewer-loading';
        loading.textContent = 'Loading preview…';
        body.replaceChildren(loading);
        this.renderFileViewer(file, body).catch(error => {
            if (this.session !== session) return;
            console.warn('[VIEWER] Preview unavailable:', error);
            this.renderFallback(file, body, error.code === 'FILES_UNSUPPORTED' ? error.message : undefined);
        });
    }

    close() {
        this.teardown();
        closeModal('fbViewer');
        window.WDPageTitle?.home();
        const loc = window.WDLinks ? WDLinks.parseLocation() : null;
        const params = new URLSearchParams(window.location.search);
        if ((loc && loc.id) || params.get('id')) {
            params.delete('id');
            const qs = params.toString();
            history.replaceState(null, '', '/files/' + (qs ? '?' + qs : ''));
        }
        if (typeof this.onClosed === 'function') this.onClosed();
    }

    teardown() {
        this.session = null;
        $('fbViewer').classList.remove('fb-viewer-integrated');
        if (this.fileViewerRequest) {
            this.fileViewerRequest.abort();
            this.fileViewerRequest = null;
        }
        if (this.fileViewerController) {
            try { this.fileViewerController.destroy(); } catch (_) { /* already disposed */ }
            this.fileViewerController = null;
        }
        const fileViewerHost = document.querySelector('#fbViewerBody .fb-file-viewer-host');
        if (fileViewerHost) fileViewerHost.remove();
    }

    syncUrlWithId(fileId) {
        const params = new URLSearchParams(window.location.search);
        if (this.state && this.state.currentFolderId) params.set('folder', this.state.currentFolderId);
        params.set('id', fileId);
        // Holm's static router drops /files/<id> on reload; query URLs do not.
        history.replaceState(null, '', '/files/?' + params.toString());
    }

    async renderFileViewer(file, body) {
        if (!window.FileboxFileViewer || typeof window.FileboxFileViewer.mount !== 'function') {
            return this.renderFallback(file, body);
        }
        const request = new AbortController();
        this.fileViewerRequest = request;
        const response = await fetch(fileboxStorage.fileUrl(file.id, false), { signal: request.signal });
        if (!response.ok) throw new Error('Fetch failed (' + response.status + ')');
        const blob = await response.blob();
        if (request.signal.aborted) return;
        const localFile = new File([blob], file.name, { type: file.mime || blob.type || 'application/octet-stream' });
        const host = document.createElement('div');
        host.className = 'fb-file-viewer-host';
        body.replaceChildren(host);
        const dark = document.documentElement.dataset.theme === 'dark';
        let reportedError = false;
        let controller = null;
        controller = await window.FileboxFileViewer.mount(host, localFile, dark ? 'dark' : 'light', (state) => {
            if (reportedError || request.signal.aborted || !host.isConnected || !state?.error) return;
            reportedError = true;
            try { controller && controller.destroy(); } catch (_) { /* already disposed */ }
            this.fileViewerController = null;
            this.renderFallback(file, body);
        }, { onClose: () => this.close(), metadata: $('fbViewerMeta').textContent });
        // Closing/switching during lazy module load must never resurrect a file.
        if (!host.isConnected || request.signal.aborted || reportedError) {
            controller.destroy();
            return;
        }
        this.fileViewerController = controller;
        this.fileViewerRequest = null;
        $('fbViewer').classList.add('fb-viewer-integrated');
    }

    renderFallback(file, body, message = 'Preview could not be loaded. Download the original file to open it.') {
        $('fbViewer').classList.remove('fb-viewer-integrated');
        const color = extColor(file.name);
        const box = $('fbViewerFallbackTemplate').content.firstElementChild.cloneNode(true);
        const tile = box.querySelector('.fb-viewer-tile');
        tile.style.background = shadeColor(color, 82);
        tile.style.color = color;
        tile.firstElementChild.textContent = fileExt(file.name);
        box.querySelector('p').textContent = message;
        body.replaceChildren(box);
    }
}

const fileboxViewer = new FileboxViewer();
if (typeof window !== 'undefined') {
    window.FileboxViewer = FileboxViewer;
    window.fileboxViewer = fileboxViewer;
}
