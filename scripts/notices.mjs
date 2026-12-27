import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import lock from '../package-lock.json' with {type:'json'}
const read=f=>readFileSync(f,'utf8').trim()
const notices=[read('LICENSE')]
for(const [dir,pkg] of Object.entries(lock.packages)){
 if(!dir||pkg.dev)continue
 const name=dir.split('node_modules/').at(-1)
 const files=readdirSync(dir).filter(f=>/^(licen[cs]e|notice)(\.|$)/i.test(f))
 let body=files.map(f=>read(dir+'/'+f)).join('\n')
 if(!body&&['agent-base','https-proxy-agent'].includes(name)){
  const match=read(dir+'/README.md').match(/Copyright \(c\) 2013 Nathan Rajlich[\s\S]+?THE SOFTWARE\./)
  if(match)body=match[0]
 }
 if(!body&&name==='@stellar/freighter-api'&&pkg.license==='Apache-2.0'){
  body='Stellar Development Foundation\n'+read('node_modules/@stellar/stellar-sdk/LICENSE')
 }
 if(!body)throw Error('Missing license for '+name)
 notices.push(name+' '+pkg.version+' ('+pkg.license+')\n'+body)
}
writeFileSync('dist/THIRD-PARTY.txt',notices.join('\n\n----------\n\n'))
console.log(notices.length-1,'runtime dependency licenses')
