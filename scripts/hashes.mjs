import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import p from '../evidence/testnet.json' with {type:'json'}
for(const [name,expected] of Object.entries(p.wasm)){
 const digest=createHash('sha256').update(readFileSync('.build/'+name+'.wasm')).digest('hex')
 assert.equal(digest,expected)
 console.log(name,digest)
}
