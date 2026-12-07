import { mkdir, copyFile, cp } from 'node:fs/promises';
const files=['index.html','style.css','app.js','engine.js','icon.svg','manifest.webmanifest','sw.js'];
await mkdir('dist',{recursive:true});
for(const file of files) await copyFile(file,`dist/${file}`);
await cp('icons','dist/icons',{recursive:true});
await copyFile('.nojekyll','dist/.nojekyll');
console.log(`Built ${files.length} app files and icons to dist/`);
