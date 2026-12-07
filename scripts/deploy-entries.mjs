export const ENTRY_PAGES=['index.html','adventure.html','adventure-encounter.html'];
export const deploymentText=text=>text
  .replace(/\/art\/\$\{encodeURIComponent\(([^)]+)\)\}/g,'${$1}')
  .replace(/(href|src)="\/cards\.html"/g,'$1="cards.html"')
  .replace(/(href|src)="\/style\.css"/g,'$1="style.css"')
  .replace(/(href|src)="\/app\.js"/g,'$1="app.js"');
export function entryHTML(source,version){
  if(!/^v[a-z0-9]+$/.test(version))throw new Error('部署版本目录无效');
  return deploymentText(source).replace('<head>',`<head>\n  <base href="./${version}/">`);
}
