(() => {
  const {calculate,templates,kinds}=globalThis.InvoiceEngine
  const {data:d,samples,editor}=JSON.parse(document.querySelector('#state').textContent)
  const sheet=document.querySelector('article'), sidebar=document.querySelector('aside')
  const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
  const titles={service:'Invoice',goods:'Sales invoice',retainer:'Retainer invoice',gst:'Tax invoice'}
  const labels={service:'Services',goods:'Goods',retainer:'Retainer',gst:'GST'}
  const pretty=value=>value[0].toUpperCase()+value.slice(1)
  const date=value=>new Date(value+'T00:00:00Z').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})
  const pair=(label,value)=>'<div class="pair"><span>'+label+'</span><b>'+esc(value)+'</b></div>'
  const block=(label,name,body)=>'<section><small>'+label+'</small><strong>'+esc(name)+'</strong><p>'+esc(body)+'</p></section>'
  function render(){
    const t=calculate(d)
    const gst=d.kind==='gst'
    const currency=new Intl.NumberFormat(d.currency==='INR'?'en-IN':'en-US',{style:'currency',currency:d.currency})
    const money=n=>currency.format(n/100)
    const brand='<div class="brand"><i></i>'+esc(d.seller)+'</div>'
    const meta='<div class="meta">'+pair('Invoice no.',d.number)+pair('Issued',date(d.issue))+pair('Due',date(d.due))+'</div>'
    const parties=block('From',d.seller,d.address)+block('Bill to',d.client,d.billing)
    const amount='<div class="balance"><small>'+(t.balance?'Balance due':'Paid in full')+' · '+d.currency+'</small><strong>'+money(t.balance)+'</strong></div>'
    const heading='<h1>'+titles[d.kind]+'</h1>'
    const project=d.reference?'<div class="project">'+esc(d.reference)+'</div>':''
    const styles={
      atelier: '<header>'+brand+project+'</header><div class="title">'+heading+meta+'</div>',
      carbon: '<header>'+brand+project+'</header><div class="title">'+heading+meta+'</div>',
      pearl: '<header>'+heading+brand+'</header><div class="title">'+project+meta+'</div>',
      signal: '<header>'+brand+meta+'</header><div class="title">'+heading+project+'</div>',
      ledger: '<header>'+brand+heading+'</header><div class="title">'+project+meta+'</div>'
    }
    const taxes=gst?'<div class="registration">'+pair('Seller GSTIN',d.sellerId)+pair('Buyer GSTIN',d.buyerId||'Unregistered')+pair('Supply',d.supply)+pair('Transport',d.transport||'—')+'</div>':''
    const rows=t.rows.map((r,i)=>'<tr>'+(gst?'<td>'+(i+1)+'</td>':'')+'<td>'+esc(r.label)+'</td>'+
      (gst?'<td>'+esc(r.code)+'</td>':'')+'<td>'+esc(r.qty)+' '+esc(r.unit)+'</td><td>'+money(r.rate)+'</td>'+
      (d.tax!=='none'?'<td>'+r.bps/100+'%</td>':'')+'<td>'+money(r.amount)+'</td></tr>').join('')
    const table='<table><thead><tr>'+(gst?'<th>#</th>':'')+'<th>Description</th>'+(gst?'<th>HSN/SAC</th>':'')+
      '<th>Qty</th><th>Rate</th>'+(d.tax!=='none'?'<th>Tax</th>':'')+'<th>Amount</th></tr></thead><tbody>'+rows+'</tbody></table>'
    const totals=pair('Subtotal',money(t.subtotal))+(t.discount?pair('Discount','−'+money(t.discount)):'')+
      (gst?pair('Taxable amount',money(t.subtotal-t.discount)):'')+
      (d.tax==='split'?pair('CGST',money(t.tax/2))+pair('SGST',money(t.tax/2)):
        d.tax==='none'?'':pair(d.tax==='integrated'?'IGST':'Tax',money(t.tax)))+
      (t.delivery?pair('Delivery',money(t.delivery)):'')+pair('Total',money(t.total))+
      (t.paid?pair('Paid',money(t.paid)):'')
    const footer='<footer>'+block('Payment details','',d.payment||'—')+block('Notes','',d.notes||'—')+'</footer>'
    const signature=gst?'<div class="sign">'+block('Terms','',d.terms||'—')+'<div>For '+esc(d.seller)+'<br><br>Authorised signatory</div></div>':''
    sheet.className=d.template
    sheet.innerHTML=styles[d.template]+'<div class="parties">'+parties+'</div>'+taxes+table+
      '<div class="closing"><div class="totals">'+totals+'</div>'+amount+footer+signature+'</div>'
    sheet.dataset.balance=String(t.balance)
    document.title=d.number+' — '+d.client
  }
  function select(key,label,values){
    return '<label>'+label+'<select data-key="'+key+'">'+values.map(v=>'<option value="'+v+'" '+(v===d[key]?'selected':'')+'>'+pretty(v)+'</option>').join('')+'</select></label>'
  }
  function input(key,label,obj=d,multi=false){
    const value=esc(obj[key])
    return '<label>'+label+(multi?'<textarea rows="3" data-key="'+key+'">'+value+'</textarea>':'<input data-key="'+key+'" value="'+value+'">')+'</label>'
  }
  function decimal(key,label,obj=d,scale=100){
    return '<label>'+label+'<input inputmode="decimal" data-scale="'+scale+'" data-key="'+key+'" value="'+(obj[key]??0)/scale+'"></label>'
  }
  function form(){
    sidebar.innerHTML='<div class="word"><i></i>Invoice Studio</div><div class="actions"><button id="print">Print / Save PDF</button><button id="save">Save JSON</button></div>'+
      '<div id="error" role="alert"></div><h2>Layout</h2><div class="choices">'+templates.map(v=>'<button data-theme="'+v+'" aria-pressed="'+(v===d.template)+'"><i></i>'+pretty(v)+'</button>').join('')+'</div>'+
      '<div class="two">'+select('kind','Invoice type',kinds)+select('currency','Currency',['USD','INR','GBP','EUR'])+'</div>'+
      '<details><summary>Invoice details</summary>'+input('number','Number')+input('reference','Project or PO')+
      '<div class="two">'+input('issue','Issued')+input('due','Due')+'</div>'+input('seller','From')+input('address','Seller details',d,true)+input('client','Bill to')+input('billing','Client details',d,true)+
      (d.kind==='gst'?input('sellerId','Seller GSTIN')+input('buyerId','Buyer GSTIN')+input('supply','Place of supply')+input('transport','Transport')+input('terms','Terms',d,true):'')+'</details>'+
      '<details open><summary>Line items</summary>'+d.items.map((r,i)=>'<fieldset data-row="'+i+'">'+input('label','Description',r)+
      '<div class="two">'+input('qty','Quantity',r)+decimal('rate','Unit price',r)+'</div><div class="two">'+input('unit','Unit',r)+(d.tax==='none'?'':decimal('bps','Tax %',r))+'</div>'+
      (d.kind==='gst'?input('code','HSN/SAC',r):'')+'<button data-remove="'+i+'" '+(d.items.length===1?'disabled':'')+'>Remove</button></fieldset>').join('')+
      '<button id="add">+ Add item</button></details><details><summary>Payment &amp; notes</summary>'+
      select('tax','Tax mode',d.kind==='gst'?['split','integrated']:['none','single'])+
      decimal('discount','Discount')+decimal('paid','Already paid')+decimal('delivery','Delivery after tax')+
      input('payment','Payment details',d,true)+input('notes','Notes',d,true)+'</details>'+
      '<details><summary>Open saved JSON</summary><input type="file" accept=".json" id="load" aria-label="Choose invoice JSON"></details><details><summary>Load a sample</summary>'+kinds.map(k=>'<button data-sample="'+k+'">'+labels[k]+'</button>').join('')+'</details>'
    update()
  }
  function update(){
    let error=''
    try{ render() }catch(e){ error=e.message }
    document.querySelector('#error').textContent=error
    sheet.hidden=!!error
    for(const id of ['print','save']) document.getElementById(id).disabled=!!error
  }
  sidebar.oninput=({target:el})=>{
    const key=el.dataset.key
    if(!key)return
    const row=el.closest('fieldset')
    const obj=row?d.items[Number(row.dataset.row)]:d
    if(el.dataset.scale){
      const parts=el.value.split('.')
      obj[key]=/^\d+(\.\d{0,2})?$/.test(el.value)?Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0')):NaN
    } else obj[key]=el.value
    if(key==='kind'||key==='tax'){
      if(key==='kind'){
        d.tax=d.kind==='gst'?'split':'none'
        if(d.kind==='gst')d.currency='INR'
      }
      if(d.tax==='none') for(const item of d.items)item.bps=0
      form()
    } else update()
  }
  sidebar.onchange=async({target})=>{
    if(target.id!=='load'||!target.files.length)return
    const file=target.files[0]
    target.value=''
    try{
      if(file.size>1000000)throw Error('Invoice JSON exceeds 1 MB')
      const next=JSON.parse(await file.text())
      calculate(next)
      if(!confirm('Replace current edits with this invoice?'))return
      for(const key of Object.keys(d))delete d[key]
      for(const key of Object.keys(next)) if(Object.hasOwn(samples.service,key) ||
        ['buyerId','sellerId','terms','supply','transport','delivery','discount','paid','payment','notes','reference','address','billing'].includes(key)) d[key]=next[key]
      form()
    }catch(e){ document.querySelector('#error').textContent='Import failed. '+e.message }
  }
  sidebar.onclick=({target})=>{
    const b=target.closest('button')
    if(!b)return
    if(b.id==='print')return window.print()
    if(b.id==='save'){
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}))
      a.download='invoice.json'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
      return
    }
    if(b.dataset.theme)d.template=b.dataset.theme
    else if(b.dataset.sample){
      if(!confirm('Replace current edits with the selected example?'))return
      for(const key of Object.keys(d))delete d[key]
      Object.assign(d,structuredClone(samples[b.dataset.sample]))
    } else if(b.id==='add')d.items.push({label:'New item',qty:1,rate:0})
    else if(b.dataset.remove!==undefined)d.items.splice(Number(b.dataset.remove),1)
    form()
  }
  if(editor){sidebar.hidden=false; form()} else render()
})()
