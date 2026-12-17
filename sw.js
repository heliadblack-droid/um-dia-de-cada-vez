// Service Worker do devocional "Um Dia de Cada Vez" — leitura offline.
//
// Mesmo padrão da coletânea:
// - index.html / navegação / manifest / ícones: NETWORK-FIRST. Online, sempre
//   busca a versão nova no servidor (mudança entra sozinha, sem reinstalar);
//   a cópia em cache só é usada sem internet, pra ler offline.
// - sw.js: nunca interceptado, nunca em cache.
// O conteúdo dos 366 dias vai dentro do próprio index.html, então guardar o
// esqueleto já guarda todos os dias, frases e a anotação fica no aparelho.

var SHELL_CACHE = 'devocional-shell-v2';
// v2: áudios da leva 1 regravados com o bloco de aplicação — cache novo
// para quem já ouviu a versão antiga receber a nova ao publicar.
var AUDIO_CACHE = 'devocional-audio-v2';
var SHELL_FILES = ['index.html', 'instalar.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(function (cache) { return cache.addAll(SHELL_FILES); })
      .catch(function () {})
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name !== SHELL_CACHE && name !== AUDIO_CACHE) return caches.delete(name);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isShell(pathname) {
  return /\/(index\.html|instalar\.html|manifest\.webmanifest|icon-(180|192|512)\.png)$/.test(pathname) ||
    pathname.endsWith('/');
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // O próprio sw.js: rede sempre, sem cache, sem interceptar.
  if (/\/sw\.js$/.test(url.pathname)) return;

  // Esqueleto do app: network-first (versão nova sempre que houver internet),
  // cache apenas como fallback pra abrir e ler offline.
  if (request.mode === 'navigate' || isShell(url.pathname)) {
    var key = request.mode === 'navigate'
      ? (/\/instalar\.html$/.test(url.pathname) ? 'instalar.html' : 'index.html')
      : url.pathname;
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(SHELL_CACHE).then(function (cache) { cache.put(key, copy); });
        }
        return response;
      }).catch(function () {
        return caches.open(SHELL_CACHE).then(function (cache) {
          return cache.match(key, { ignoreSearch: true });
        }).then(function (cached) {
          if (cached) return cached;
          return new Response('Sem internet no momento. Abra o app conectado uma vez para ele ficar guardado no aparelho.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      })
    );
  }
  // Áudios do devocional (audio/dia-NNN.mp3): cache-first. Ouviu uma vez
  // com internet, toca offline depois. Dia ainda sem áudio (404) não entra
  // no cache, pra o aviso "em breve" não ficar preso quando a leva sair.
  if (/\/audio\/dia-\d{3}\.mp3$/.test(url.pathname) && !request.headers.get('range')) {
    event.respondWith(
      caches.open(AUDIO_CACHE).then(function (cache) {
        return cache.match(request, { ignoreSearch: true }).then(function (cached) {
          if (cached) return cached;
          return fetch(request).then(function (response) {
            if (response && response.status === 200) {
              cache.put(request, response.clone());
            }
            return response;
          });
        });
      })
    );
    return;
  }

  // Qualquer outra coisa: comportamento normal do navegador.
});
