// Keep the extension-partitioned Naver login cookies in sync with their source cookies.
globalThis.CZCookieBridge = (() => {
  const COOKIE_DEFS = [
    {name: 'NID_AUT', domain: '.naver.com', url: 'https://nid.naver.com/nidlogin.login'},
    {name: 'NID_SES', domain: '.naver.com', url: 'https://nid.naver.com/nidlogin.login'}
  ];
  const queues = new Map();

  function partitionKey() {
    return {topLevelSite: \`chrome-extension://\${chrome.runtime.id}\`};
  }

  function cookieDomain(cookie) {
    return String(cookie?.domain || '').replace(/^\./, '').toLowerCase();
  }

  function findDefinition(cookie) {
    return COOKIE_DEFS.find(def =>
      def.name === cookie?.name && cookieDomain(cookie) === def.domain.replace(/^\./, '')
    );
  }

  async function mirror(cookie, def) {
    if (!cookie || cookie.partitionKey) return;
    const mutable = {...cookie};
    delete mutable.hostOnly;
    delete mutable.session;
    delete mutable.firstPartyDomain;
    delete mutable.partitionKey;
    delete mutable.storeId;

    await chrome.cookies.set({
      ...mutable,
      url: def.url,
      secure: true,
      sameSite: 'no_restriction',
      partitionKey: partitionKey()
    });
  }

  async function removeMirror(def) {
    await chrome.cookies.remove({
      url: def.url,
      name: def.name,
      partitionKey: partitionKey()
    });
  }

  function sync(def) {
    const previous = queues.get(def.name) || Promise.resolve();
    const current = previous.catch(() => {}).then(async () => {
      // Re-read the source rather than trusting the event payload. This makes
      // add/change/remove/overwrite events converge on the current source state.
      const source = await chrome.cookies.get({name: def.name, url: def.url});
      if (source && !source.partitionKey) await mirror(source, def);
      else await removeMirror(def);
    });
    queues.set(def.name, current);
    return current.finally(() => {
      if (queues.get(def.name) === current) queues.delete(def.name);
    });
  }

  async function init() {
    await Promise.all(COOKIE_DEFS.map(def =>
      sync(def).catch(error => {
        console.warn('[치지직 통합관제실] cookie bridge sync failed:', error);
      })
    ));
  }

  chrome.cookies.onChanged.addListener(changeInfo => {
    const cookie = changeInfo?.cookie;
    if (!cookie || cookie.partitionKey) return;
    const def = findDefinition(cookie);
    if (!def) return;
    sync(def).catch(error => {
      console.warn('[치지직 통합관제실] cookie change sync failed:', error);
    });
  });

  return Object.freeze({init});
})();
