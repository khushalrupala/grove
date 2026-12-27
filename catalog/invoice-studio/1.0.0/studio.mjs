import {readFileSync, writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import './engine.js'
export const {calculate,templates,kinds}=globalThis.InvoiceEngine
const read = path => readFileSync(new URL(path,import.meta.url),'utf8')
export const samples = {service:JSON.parse(read('example.json')), ...JSON.parse(read('examples.json'))}
const fonts=[
  ['Manrope','-variable/manrope','latin-wght','200 800'],
  ['Newsreader','-variable/newsreader','latin-wght','200 800'],
  ['Plex','/ibm-plex-mono','latin-400','400'],
  ['Gujarati','/noto-sans-gujarati','gujarati-400','400']
]
function embedFonts(){
  return fonts.map(([family,folder,variant,weight])=>{
    const dir='node_modules/@fontsource'+folder+'/'
    const path=dir+'files/'+folder.split('/')[1]+'-'+variant+'-normal.woff2'
    const data=readFileSync(new URL(path,import.meta.url)).toString('base64')
    const license=read(dir+'LICENSE').replaceAll('*/','* /').replaceAll('<','&lt;')
    return '/* '+license+' */\n@font-face{font-family:'+family+';font-weight:'+weight+';src:url(data:font/woff2;base64,'+data+') format("woff2")}'
  }).join('\n')
}
export function documentHTML(data, {editor=true,fonts=false}={}){
  calculate(data)
  const state=JSON.stringify({data, samples:editor?samples:{},editor}).replaceAll('<','\\u003c')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Invoice Studio</title><style>${fonts?embedFonts():''}\n${read('styles.css')}</style></head>
<body><aside hidden></aside><main><article></article></main>
<script type="application/json" id="state">${state}</script>
<script>${read('engine.js')};\n${read('editor.js')}</script></body></html>`
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2)
  const [input,output,...rest]=args.filter(x=>!x.startsWith('--'))
  if(input==='list') console.log(JSON.stringify({templates,kinds}))
  else if(input==='example' && Object.hasOwn(samples,output)) console.log(JSON.stringify(samples[output],null,2))
  else {
    if(!input || rest.length || args.some(x=>x.startsWith('--')&&!['--fonts','--print','--json'].includes(x)))
      throw Error('node studio.mjs input.json [new.html] [--print] [--fonts] [--json]')
    const data=JSON.parse(readFileSync(input==='-'?0:input,'utf8'))
    const result=calculate(data)
    if(output) writeFileSync(output,documentHTML(data,{editor:!args.includes('--print'),fonts:args.includes('--fonts')}),{flag:'wx',mode:0o600})
    console.log(JSON.stringify({number:data.number,currency:data.currency,...result,output}))
  }
}
