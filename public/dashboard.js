(() => {
  const root = document.querySelector('[data-dashboard]');
  if (!root || typeof Chart === 'undefined') return;
  const fields = ['department', 'faculty', 'batch', 'curriculum', 'academic_level'];
  const charts = {};
  const colors = ['#2563eb','#0f9f91','#8b5cf6','#f59e0b','#e35d82','#64748b','#06b6d4','#84a54b','#d97706','#6366f1'];
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const number = n => Number(n || 0).toLocaleString();
  const selected = () => Object.fromEntries(fields.map(f => [f, document.getElementById(`filter-${f}`).value]).filter(([,v]) => v));
  const chartOptions = (type, field) => ({
    responsive:true, maintainAspectRatio:false, animation:{duration:240},
    plugins:{legend:{display:type==='doughnut'||type==='pie',position:'bottom',labels:{color:css('--muted'),usePointStyle:true,boxWidth:8,padding:16}},tooltip:{enabled:true,backgroundColor:css('--tooltip'),titleColor:css('--text'),bodyColor:css('--text'),borderColor:css('--border'),borderWidth:1,padding:11,callbacks:{label:c=>`${c.label}: ${number(c.raw)} records`}}},
    scales:(type==='doughnut'||type==='pie')?{}:{x:{grid:{color:css('--grid')},ticks:{color:css('--muted'),maxRotation:0,autoSkip:true}},y:{beginAtZero:true,grid:{color:css('--grid')},ticks:{color:css('--muted'),precision:0}}},
    onClick:(_event,elements,chart)=>{if(!elements.length||!field)return;const item=chart.data.labels[elements[0].index];const select=document.getElementById(`filter-${field}`);if(select&&[...select.options].some(o=>o.value===item)){select.value=item;refresh();}}
  });
  function renderChart(id, rows, type='bar', field=null, horizontal=false) {
    const canvas=document.getElementById(id); if(!canvas)return;
    const values=(rows||[]).filter(r=>r.label!=='Not Provided');
    const empty=id==='levelChart'?'levelEmpty':id==='genderChart'?'genderEmpty':null;
    if(empty){document.getElementById(empty).hidden=values.length>0;canvas.parentElement.hidden=values.length===0;}
    if(charts[id])charts[id].destroy();
    if(!values.length){return;}
    const data={labels:values.map(x=>x.label),datasets:[{label:'Student records',data:values.map(x=>x.value),backgroundColor:type==='line'?'rgba(37,99,235,.13)':values.map((_,i)=>colors[i%colors.length]),borderColor:type==='line'?'#2563eb':values.map((_,i)=>colors[i%colors.length]),borderWidth:type==='line'?2:1,borderRadius:type==='bar'?6:0,fill:type==='line',tension:.32,pointRadius:type==='line'?4:0,pointHoverRadius:6}]};
    const opts=chartOptions(type,field); if(horizontal){opts.indexAxis='y';opts.scales={x:{beginAtZero:true,grid:{color:css('--grid')},ticks:{color:css('--muted'),precision:0}},y:{grid:{display:false},ticks:{color:css('--muted')}}};}
    charts[id]=new Chart(canvas,{type,data,options:opts});
  }
  function updateOptions(options) {
    const plurals={department:'departments',faculty:'faculties',batch:'batches',curriculum:'curricula',academic_level:'academic levels'};
    for(const field of fields){const select=document.getElementById(`filter-${field}`),old=select.value,values=[...(options[field]||[])];if(old&&!values.includes(old))values.push(old);values.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));select.innerHTML=`<option value="">All ${plurals[field]}</option>`+values.map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');if(old)select.value=old;}
  }
  function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function paint(d){
    window.NCIT_LAST_DATA=d;
    document.getElementById('kpiTotal').textContent=number(d.total);
    document.getElementById('kpiDepartments').textContent=number(d.departments);
    document.getElementById('kpiFaculties').textContent=number(d.faculties);
    document.getElementById('kpiBatches').textContent=number(d.batches);
    renderChart('deptChart',d.dept,'bar','department',true);
    renderChart('facultyChart',d.faculty,'doughnut','faculty');
    renderChart('batchChart',d.batch,'line','batch');
    renderChart('curriculumChart',d.curriculum,'doughnut','curriculum');
    renderChart('levelChart',d.academicLevel,'doughnut',null);
    renderChart('genderChart',d.gender,'doughnut',null);
    const list=document.getElementById('insightsList');list.innerHTML='';
    (d.insights||[]).forEach((s,i)=>{const li=document.createElement('li'),n=document.createElement('span');n.textContent=i+1;li.append(n,document.createTextNode(s));list.append(li);});
    const active=Object.entries(selected());document.getElementById('filterSummary').textContent=active.length?`${number(d.total)} records · ${active.map(([k,v])=>`${k.replace('_',' ')}: ${v}`).join(' · ')}`:`Showing all ${number(d.total)} student records`;
    document.getElementById('lastUpdated').textContent=`● Updated ${new Date().toLocaleTimeString()}`;
  }
  let pending;
  async function refresh(){clearTimeout(pending);pending=setTimeout(async()=>{const loading=document.getElementById('loadingState');loading.hidden=false;try{const params=new URLSearchParams(selected());const res=await fetch(`/api/dashboard?${params}`,{headers:{Accept:'application/json'}});if(!res.ok)throw new Error('Dashboard request failed');const data=await res.json();updateOptions(data.options);paint(data);}catch(e){console.error(e);document.getElementById('filterSummary').textContent='Could not refresh dashboard. Check the server connection.';}finally{loading.hidden=true;}},100);}
  fields.forEach(f=>document.getElementById(`filter-${f}`).addEventListener('change',refresh));
  document.getElementById('resetFilters').addEventListener('click',()=>{fields.forEach(f=>document.getElementById(`filter-${f}`).value='');refresh();});
  if(window.NCIT_INITIAL_DATA)paint(window.NCIT_INITIAL_DATA);
  refresh();
  document.addEventListener('ncit-theme-changed',()=>{if(window.NCIT_LAST_DATA)paint(window.NCIT_LAST_DATA);});
})();
