// Shared by the browser editor and the agent. All money is integer minor units.
(() => {
  const templates = ['atelier','carbon','pearl','signal','ledger']
  const kinds = ['service','goods','retainer','gst']
  function check(ok, field) {
    if (!ok) throw Error('Check ' + field)
  }
  function integer(value, max, label) {
    check(Number.isSafeInteger(value) && value >= 0 && value <= max, label)
    return value
  }
  function text(value, label, limit=200) {
    check(typeof value === 'string' && value.trim() && value.length <= limit, label)
  }
  function date(value) {
    check(/^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0,10) === value, 'date')
  }
  function calculate(d) {
    check(templates.includes(d.template) && kinds.includes(d.kind), 'template or kind')
    check(['USD','INR','EUR','GBP'].includes(d.currency), 'currency')
    check(['none','single','split','integrated'].includes(d.tax), 'tax mode')
    for(const k of ['seller','client','number']) text(d[k], k, 90)
    date(d.issue)
    date(d.due)
    check(d.issue <= d.due,'due date')
    for(const k of ['address','billing','notes','payment','sellerId','buyerId','supply','transport','terms','reference'])
      if(d[k] !== undefined) check(typeof d[k] === 'string' && d[k].length <= 450,k)
    if(d.kind === 'gst'){
      check(d.currency === 'INR' && ['split','integrated'].includes(d.tax),'GST settings')
      for(const key of ['sellerId','supply','address','billing']) text(d[key],key)
    } else check(['none','single'].includes(d.tax),'tax mode')
    check(Array.isArray(d.items) && d.items.length > 0 && d.items.length <= 200,'items')
    const paid = integer(d.paid ?? 0,1e13,'paid')
    const discount = integer(d.discount ?? 0,1e13,'discount')
    const delivery = integer(d.delivery ?? 0,1e13,'delivery')
    const rows = d.items.map(item=>{
      text(item.label,'description',180)
      if(item.code) text(item.code,'code',24)
      if(item.unit) text(item.unit,'unit',16)
      if(d.kind==='gst') text(item.code,'HSN/SAC',24)
      const qty=String(item.qty)
      check(/^\d{1,7}(\.\d{1,3})?$/.test(qty) && Number(qty)>0,'quantity')
      const units=BigInt(qty.split('.')[0])*1000n+BigInt((qty.split('.')[1]||'').padEnd(3,'0'))
      const rate=integer(item.rate,1e12,'rate')
      const amount=integer(Number((units*BigInt(rate)+500n)/1000n),1e13,'line amount')
      const bps=integer(item.bps ?? 0,10000,'tax rate')
      check(d.tax!=='none'||!bps,'unexpected tax')
      check(d.tax!=='split'||bps%2===0,'split tax rate')
      return {...item,amount,bps}
    })
    const subtotal=integer(rows.reduce((sum,r)=>sum+r.amount,0),1e13,'subtotal')
    check(discount<=subtotal,'discount exceeds subtotal')
    // Allocate the discount cumulatively so rounding never loses a cent.
    let running=0, allocated=0, tax=0
    const round=(x,y,z)=>Number((BigInt(x)*BigInt(y)+BigInt(z)/2n)/BigInt(z))
    for(const row of rows){
      running+=row.amount
      const share=subtotal ? round(running,discount,subtotal) : 0
      row.net=row.amount-(share-allocated)
      allocated=share
      const parts=d.tax==='split'?2:1
      row.tax=parts*round(row.net,row.bps/parts,10000)
      tax+=row.tax
    }
    const total=subtotal-discount+tax+delivery
    check(paid<=total,'payment exceeds total')
    return {rows,subtotal,discount,delivery,tax,total,paid,balance:total-paid}
  }
  globalThis.InvoiceEngine={calculate,templates,kinds}
})()
