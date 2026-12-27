import assert from 'node:assert/strict'
import {samples,calculate,documentHTML,templates} from './studio.mjs'
const {gst,service}=samples
for(const d of Object.values(samples)) for(const template of templates){
  assert.equal(calculate({...d,template}).balance,calculate(d).balance)
  assert.ok(documentHTML({...d,template}).includes('Invoice Studio'))
}
assert.equal(calculate(gst).tax,1444950)
assert.equal(calculate(gst).balance,30343950)
assert.equal(calculate({...gst,tax:'integrated'}).balance,30343950)
assert.equal(calculate(service).balance,300000)
assert.equal(calculate({...service,discount:0,paid:0,items:[{label:'A',qty:'0.125',rate:100}]}).balance,13)
for(const patch of [{paid:-1},{discount:900000},{items:[]},{due:'2026-02-31'},{currency:'ZZZ'},{items:[{label:'A',qty:1,rate:1.23}]}])
  assert.throws(()=>calculate({...service,...patch}))
assert.ok(!documentHTML({...service,client:'</script><img onerror=alert(1)>'}).includes('</script><img'))
console.log('Passed four sample types, five layouts, GST, rounding, validation and HTML escaping')

const two = [{label:'A',qty:1,rate:1,bps:500},{label:'B',qty:1,rate:1,bps:500}]
const trial=calculate({...service,items:two,discount:1,paid:0,tax:'single'})
assert.equal(trial.rows.reduce((s,r)=>s+r.net,0),1)
assert.equal(trial.balance,1)
assert.equal(calculate({...service,paid:400000}).balance,0)
assert.throws(()=>calculate({...gst,items:[{...gst.items[0],code:''}]}))
assert.throws(()=>calculate({...service,items:[{label:'A',qty:'1.3333',rate:1}]}))
