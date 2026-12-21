const {U}=require('./ids.json');const base='http://localhost:3002/api/v1';
const j=async(t,p)=>{const r=await fetch(base+p,{headers:{Authorization:'Bearer '+t}});return{s:r.status,b:await r.json().catch(()=>null)}};
const rc=id=>`/analytics/parents/me/children/${id}/report-card`;
(async()=>{
 const res=[];const t=(n,ok,d)=>{res.push({n,ok,d});};
 let r=await j(U.parentA.token,rc(U.kidA.id));t('A sees kidA completion 70, name kidA',r.s===200&&r.b.data.courseCompletionPercentage===70&&r.b.data.studentName==='kidA Test',r.b?.data?.courseCompletionPercentage);
 r=await j(U.parentA.token,rc(U.kidB.id));t('A sees kidB completion 40, name kidB',r.s===200&&r.b.data.courseCompletionPercentage===40&&r.b.data.studentName==='kidB Test',r.b?.data?.courseCompletionPercentage);
 r=await j(U.parentB.token,rc(U.kidD.id));t('B sees kidD completion 55',r.s===200&&r.b.data.courseCompletionPercentage===55,r.b?.data?.courseCompletionPercentage);
 r=await j(U.parentA.token,'/parents/me/dashboard?sections=overview,upcoming');t('A overview lists kidA+kidB only (not C suspended, not D)',(()=>{const s=JSON.stringify(r.b);return s.includes('kidA')&&s.includes('kidB')&&!s.includes('kidD')&&!s.includes('kidC')})(),JSON.stringify(r.b?.data?.children?.map?.(c=>c.displayName||c.studentName||c.name)));
 r=await j(U.parentA.token,`/parents/me/dashboard?sections=overview,upcoming&studentId=${U.kidB.id}`);t('A dashboard kidB selected',r.s===200,Object.keys(r.b?.data||{}).join(','));
 r=await j(U.parentA.token,`/parents/me/children/${U.kidB.id}/academic-record`);t('A academic-record kidB: body restricted (results null + restriction msg)',r.s===200&&r.b.data.results===null&&!!r.b.data.resultsRestriction&&r.b.data.feedback===null,r.b?.data?.resultsRestriction);
 r=await j(U.parentA.token,`/parents/me/children/${U.kidA.id}/academic-record`);t('A academic-record kidA: unrestricted',r.s===200&&r.b.data.resultsRestriction===null,'');
 console.table(res);
})();
