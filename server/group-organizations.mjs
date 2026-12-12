import {recordId,requireValue} from './validation.mjs';
const one=async(db,sql,args)=>(await db.query(sql,args)).rows[0];
export async function companyForContest(tx,gid,company){
 const rows=(await tx.query("SELECT d.company,d.id FROM org_directory d WHERE d.company_id=$1 AND (d.group_id=$2 OR d.state='global') AND NOT d.archived AND d.division<>'' FOR SHARE",[recordId(company),gid])).rows;
 requireValue(rows.length>=2,'Для соревнования добавь в компанию хотя бы два подразделения');return rows[0].company;
}
export async function chooseOrganization(tx,user,c){
 const gid=recordId(c.groupId);requireValue(await one(tx,'SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2 FOR SHARE',[gid,user]),'Вступи в эту группу',403);
 let cid=null,did=null,company=null,division=null;
 if(c.companyId!=null){
  cid=recordId(c.companyId);const co=await one(tx,"SELECT co.name FROM org_companies co WHERE co.id=$1 AND EXISTS(SELECT 1 FROM org_directory d WHERE d.company_id=co.id AND NOT d.archived AND (d.group_id=$2 OR d.state='global'))",[cid,gid]);requireValue(co,'Выбери компанию из справочника группы');company=co.name;
  if(c.divisionId!=null){did=recordId(c.divisionId);const row=await one(tx,"SELECT division FROM org_directory WHERE id=$1 AND company_id=$2 AND NOT archived AND division<>'' AND (group_id=$3 OR state='global') FOR SHARE",[did,cid,gid]);requireValue(row,'Это подразделение не входит в выбранную компанию');division=row.division}
 }else requireValue(c.divisionId==null,'Сначала выбери компанию');
 const old=await one(tx,'SELECT h.company_id,h.division_id FROM group_organization_choices h JOIN memberships m ON m.group_id=h.group_id AND m.user_id=h.user_id WHERE h.group_id=$1 AND h.user_id=$2 AND h.changed_at>=m.joined_at ORDER BY h.revision DESC LIMIT 1',[gid,user]);if((old?.company_id??null)===cid&&(old?.division_id??null)===did)return;
 await tx.query('INSERT INTO group_organization_choices(group_id,user_id,company_id,division_id,company_name,division_name) VALUES($1,$2,$3,$4,$5,$6)',[gid,user,cid,did,company,division]);
}
export async function myOrganizations(tx,actor){
 return (await tx.query(`SELECT DISTINCT ON(h.group_id) h.group_id AS "groupId",h.company_id AS "companyId",h.division_id AS "divisionId",h.company_name AS company,h.division_name AS division FROM group_organization_choices h JOIN memberships m ON m.group_id=h.group_id AND m.user_id=h.user_id WHERE h.user_id=$1 AND h.changed_at>=m.joined_at ORDER BY h.group_id,h.revision DESC`,[actor])).rows;
}
