(function () {
    const params = new URLSearchParams(window.location.search);
    if (params.has('impa') || params.get('tool') === 'catalog'
        || (params.has('q') && !params.has('tool'))
        || window.location.hash === '#tab-impa') {
        params.delete('tool');
        const query = params.toString();
        window.location.replace(`/impa${query ? `?${query}` : ''}`);
        return;
    }

    async function boot() {
        await TVC_MaritimeToolkit.init();
        const tool = TVC_MaritimeToolkit.resolveToolkitToolFromLocation();
        if (tool) TVC_MaritimeToolkit.openToolkitModule(tool, { scroll: false, syncUrl: true });
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
