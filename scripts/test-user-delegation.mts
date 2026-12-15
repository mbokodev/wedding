import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
const url = new URL(process.env.DATABASE_URL!);
assert(['localhost','127.0.0.1'].includes(url.hostname), 'Local database only');
const db = new PrismaClient({adapter:new PrismaPg({connectionString:url.href})});
const prefix = `qa${Date.now()}`;
const ids: string[]=[];
async function fixture(role: 'ADMIN'|'USER'|'SUPER_ADMIN', quota: number|null) {
 const user=await db.user.create({data:{fullName:prefix+role,email:prefix+role+'@example.test',passwordHash:'test-no-login',role,quota}});ids.push(user.id);
 return {user,cookie:await session(user.id)};
}
async function session(id:string) {
 const token=randomBytes(32).toString('base64url');
 await db.session.create({data:{userId:id,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+600000)}});
 return `wedding_session=${token}`;
}
async function get(path:string,cookie:string) {return fetch('http://localhost:3000'+path,{headers:{cookie},redirect:'manual'});}
function decode(s:string) {return s.replace(/&quot;/g,'"').replace(/&#x27;/g,"'").replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>');}
function payload(html:string,values:Record<string,string>) {
 const form = (html.match(/<form\b[\s\S]*?<\/form>/g)||[]).find(f=>f.includes('name="fullName"')||f.includes('name="guestName"')||f.includes('Supprimer'));
 assert(form,'Form found');
 const data=new FormData();
 for(const input of form.match(/<input\b[^>]*>/g)||[]) {
  const name=input.match(/name="([^"]+)"/)?.[1]; const value=input.match(/value="([^"]*)"/)?.[1]??'';
  if(name?.startsWith('$ACTION'))data.append(decode(name),decode(value));
 }
 assert([...data.keys()].length>0,'Server action fields');
 for(const [k,v] of Object.entries(values))data.set(k,v);
 return data;
}
async function post(path:string,cookie:string,html:string,values:Record<string,string>) {
 return fetch('http://localhost:3000'+path,{method:'POST',headers:{cookie,origin:'http://localhost:3000'},body:payload(html,values),redirect:'manual'});
}
const values=(name:string,quota:string,role='USER')=>({fullName:prefix+name,phone:'',role,quota,password:randomBytes(12).toString('hex')});
try {
 const admin=await fixture('ADMIN',10); const other=await fixture('USER',1);
 const html=await (await get('/admin/users/new',admin.cookie)).text();
 assert(html.includes('value="USER"'),'USER choice available');
 assert(!html.includes('<option value="SUPER_ADMIN"'),'No privilege escalation option');
 let res=await post('/admin/users/new',admin.cookie,html,values('child','4'));assert.equal(res.status,303);
 const child=await db.user.findFirstOrThrow({where:{fullName:prefix+'child'}});ids.push(child.id);
 assert.equal(child.role,'USER');assert.equal(child.parentId,admin.user.id);assert.equal(child.quota,4);
 assert.equal((await db.user.findUniqueOrThrow({where:{id:admin.user.id}})).quota,6);
 await post('/admin/users/new',admin.cookie,html,values('escalation','1','SUPER_ADMIN'));
 assert.equal(await db.user.count({where:{fullName:prefix+'escalation'}}),0);
 await post('/admin/users/new',admin.cookie,html,values('overflow','7'));
 assert.equal(await db.user.count({where:{fullName:prefix+'overflow'}}),0);
 const cookie=await session(child.id);
 for(const route of ['/admin/users','/admin/users/new','/admin/settings','/check-in']) {
  res=await get(route,cookie);assert.equal(res.status,307,route);
 }
 await post('/admin/users/new',cookie,html,values('forbidden','1'));
 assert.equal(await db.user.count({where:{fullName:prefix+'forbidden'}}),0);
 const ticketsHtml=await (await get('/admin/tickets/new',cookie)).text();
 for(let i=0;i<2;i++) {res=await post('/admin/tickets/new',cookie,ticketsHtml,{guestName:prefix+'guest'+i,ticketType:'couple',relationship:' Frère '});assert.equal(res.status,303);}
 await post('/admin/tickets/new',cookie,ticketsHtml,{guestName:prefix+'overflowguest',ticketType:'simple'});
 assert.equal(await db.ticket.count({where:{createdById:child.id}}),2);
 const ticket=await db.ticket.findFirstOrThrow({where:{createdById:child.id}});
 assert.equal((await get(`/admin/tickets/${ticket.id}`,cookie)).status,307);
 assert.equal((await get(`/admin/tickets/${ticket.id}/invitation`,other.cookie)).status,307);
 const list=await (await get('/admin/tickets',cookie)).text();
 assert(!list.includes('>Modifier</'));assert(!list.includes('href="/admin/users"'));
 // Two concurrent allocations of 4 from remaining 6: only one may succeed.
 await Promise.all(['racea','raceb'].map(n=>post('/admin/users/new',admin.cookie,html,values(n,'4'))));
 const racers=await db.user.findMany({where:{fullName:{in:[prefix+'racea',prefix+'raceb']}}});ids.push(...racers.map(u=>u.id));
 assert.equal(racers.length,1);assert.equal((await db.user.findUniqueOrThrow({where:{id:admin.user.id}})).quota,2);
 const editHtml=await (await get(`/admin/users/${child.id}`,admin.cookie)).text();
 // Can't reclaim places already represented by two couple tickets.
 await post(`/admin/users/${child.id}`,admin.cookie,editHtml,{...values('child','3'),email:child.email!,password:''});
 assert.equal((await db.user.findUniqueOrThrow({where:{id:child.id}})).quota,4);
 assert.equal((await get(`/admin/users/${other.user.id}`,admin.cookie)).status,404);
 // Reclaim unused places from the successfully created race user.
 const race=racers[0];
 const raceEdit=await (await get(`/admin/users/${race.id}`,admin.cookie)).text();
 await post(`/admin/users/${race.id}`,admin.cookie,raceEdit,{...values('raceupdated','1'),email:race.email!,password:''});
 assert.equal((await db.user.findUniqueOrThrow({where:{id:admin.user.id}})).quota,5);
 assert.equal((await db.user.findUniqueOrThrow({where:{id:race.id}})).quota,1);
 // Duplicate identifier rolls back quota deduction too.
 await post('/admin/users/new',admin.cookie,html,values('child','1'));
 assert.equal((await db.user.findUniqueOrThrow({where:{id:admin.user.id}})).quota,5);
 // A USER cannot call a ticket modification action taken from a super admin form.
 const superadmin=await fixture('SUPER_ADMIN',null);
 const ticketEdit=await (await get(`/admin/tickets/${ticket.id}`,superadmin.cookie)).text();
 assert.equal(ticket.relationship,'Frère');
 assert(ticketEdit.includes('value="Frère"'));
 for (const relationship of ['Ami de la famille', '']) {
  const path = `/admin/tickets/${ticket.id}`;
  const edit = await (await get(path,superadmin.cookie)).text();
  const response = await post(path,superadmin.cookie,edit,{guestName:ticket.guestName,guestCount:'2',relationship});
  assert.equal(response.status,303);
  assert.equal((await db.ticket.findUniqueOrThrow({where:{id:ticket.id}})).relationship,relationship || null);
 }
 await post(`/admin/tickets/${ticket.id}`,cookie,ticketEdit,{guestName:'Forbidden change',guestCount:'1'});
 assert.equal((await db.ticket.findUniqueOrThrow({where:{id:ticket.id}})).guestCount,2);
 // Delete own ticket, reject deletion after scan, and hide the button.
 const deletable=await db.ticket.create({data:{reference:prefix+'delete',token:prefix+'delete',guestName:'Test suppression',guestCount:1,createdById:admin.user.id}});
 const deleteHtml=await (await get('/admin/tickets',admin.cookie)).text();
 assert(deleteHtml.includes('Supprimer'));
 await db.ticket.update({where:{id:deletable.id},data:{status:'CHECKED_IN'}});
 await post('/admin/tickets',admin.cookie,deleteHtml,{});
 assert(await db.ticket.findUnique({where:{id:deletable.id}}),'Scanned ticket must remain');
 const scannedHtml=await (await get('/admin/tickets',admin.cookie)).text();
 assert(!scannedHtml.includes('>Supprimer</'));
 await db.ticket.update({where:{id:deletable.id},data:{status:'ACTIVE'}});
 await post('/admin/tickets',admin.cookie,deleteHtml,{});
 assert.equal(await db.ticket.findUnique({where:{id:deletable.id}}),null);
 console.log('PASS: delegation, quota deduction, escalation denied, USER routes/actions blocked, couple accounting, quota exhaustion, ownership, concurrent allocations and minimum quota.');
} finally {
 // Include any fixtures created just before a failed assertion.
 const all=await db.user.findMany({where:{fullName:{startsWith:prefix}},select:{id:true}});
 const allIds=all.map(u=>u.id);
 await db.ticket.deleteMany({where:{createdById:{in:allIds}}});
 await db.user.updateMany({where:{id:{in:allIds}},data:{parentId:null}});
 await db.user.deleteMany({where:{id:{in:allIds}}});
 await db.$disconnect();
}
