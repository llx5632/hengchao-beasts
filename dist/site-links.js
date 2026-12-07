// Public pages stay at the site root; only their assets use the build directory.
export function siteLinks(baseURI){
  if(!baseURI)return {home:'./',adventure:'adventure.html',encounter:'adventure-encounter.html',supply:'./#supply',codex:'./#codex',collection:'./#collection'};
  const directory=new URL('.',baseURI);
  const root=/\/v[a-z0-9]+\/$/.test(directory.pathname)?new URL('../',directory):directory;
  return {home:root.href,adventure:new URL('adventure.html',root).href,encounter:new URL('adventure-encounter.html',root).href,supply:new URL('#supply',root).href,codex:new URL('#codex',root).href,collection:new URL('#collection',root).href};
}
