// Truffle offline support, through the shared service worker engine
// (shared/mini-sw.X.Y.Z.js, from the mini-apps template; see its README,
// "Offline"). The page and CyberChef's main files (about 14 MB) are saved on
// install. CyberChef loads each group of operations (modules/) only when a
// recipe needs it, and those are kept once used, so recipes you have run work
// offline. Operations that reach out on purpose (HTTP request, DNS over HTTPS,
// Show on map) still need the network; other origins are never touched.
//
// CyberChef's own files keep their upstream names between releases, so they
// are network-first (the browser revalidates them cheaply) and only our files
// (truffle/name.<hash>.ext, shared/, icons/*.vN.*) are cache-first. Nothing
// you type is ever stored by the worker: it only keeps files the site serves.
self.MINI_SW = {
  name: 'truffle',
  version: 'v1',
  pages: ['/'],
  versioned: /^\/(truffle|shared|icons)\//,
};
importScripts('/shared/mini-sw.1.0.0.js');
