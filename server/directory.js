import {stmt,requireThat,isId,clean} from './http.js';

const PAGE_SIZE=20;

// A page cursor is a stable pair. New registrations don't shift the next page.
export async function directory(db,params=new URLSearchParams()) {
  const q=clean(params.get('q')||'',255);
  const role=params.get('role');
  const before=params.get('before');
  const id=params.get('id');
  const filters=[], args=[];
  if(role) {
    requireThat(['learner','admin'].includes(role));
    filters.push('role=?');
    args.push(role);
  }
  if(q) {
    filters.push("instr(lower(name||' '||email),lower(?))>0");
    args.push(q);
  }
  const where=()=>filters.length?' WHERE '+filters.join(' AND '):'';
  const count=stmt(db,'SELECT count(*) AS total FROM users'+where(),...args);
  if(before || id) {
    requireThat(isId(id) && before && before.length<=40);
    filters.push('(created_at,id)<(?,?)');
    args.push(before,id);
  }
  // Only aggregate the accounts in this page. No history or answers are sent.
  const page=stmt(db,`WITH page AS MATERIALIZED (
    SELECT id,name,email,role,created_at FROM users ${where()}
    ORDER BY created_at DESC,id DESC LIMIT ?
  ), versions AS (
    SELECT user_id,topic_id,max(quiz_version) AS version
    FROM attempts WHERE user_id IN (SELECT id FROM page) GROUP BY user_id,topic_id
  ), progress AS (
    SELECT v.user_id,v.topic_id,v.version,count(*) AS tries,max(a.score) AS best,max(a.total) AS total
    FROM versions v JOIN attempts a ON a.user_id=v.user_id AND a.topic_id=v.topic_id
      AND a.quiz_version=v.version GROUP BY v.user_id,v.topic_id
  ), stats AS (
    SELECT p.user_id,sum(p.tries) AS attempts,
      sum(CASE WHEN p.version=t.version AND p.total>0 AND p.best=p.total THEN 1 ELSE 0 END) AS passed
    FROM progress p LEFT JOIN topics t ON t.id=p.topic_id GROUP BY p.user_id
  )
  SELECT p.id,p.name,p.email,p.role,p.created_at AS createdAt,
    coalesce(s.attempts,0) AS attempts,coalesce(s.passed,0) AS passed,
    (SELECT max(completed_at) FROM attempts WHERE user_id=p.id) AS lastActivity,
    (SELECT count(*) FROM (SELECT 1 FROM attempts WHERE user_id=p.id LIMIT 50)) AS recent,
    (SELECT avg(percent) FROM (SELECT score*100.0/total AS percent FROM attempts
      WHERE user_id=p.id ORDER BY completed_at DESC,rowid DESC LIMIT 50)) AS avgPercent
  FROM page p LEFT JOIN stats s ON s.user_id=p.id
  ORDER BY p.created_at DESC,p.id DESC`,...args,PAGE_SIZE+1);
  const [counts,entries]=await db.batch([count,page]);
  const users=entries.results.slice(0,PAGE_SIZE).map(({passed,attempts,recent,lastActivity,avgPercent,...user})=>({
    ...user,stats:{passed,attempts,sessions:Math.max(attempts,recent),lastActivity,avgPercent}
  }));
  const last=users.at(-1);
  const next=entries.results.length>PAGE_SIZE?{before:last.createdAt,id:last.id}:null;
  return {users,total:counts.results[0].total,next};
}

export async function overview(db) {
  const [counts,activity]=await db.batch([
    stmt(db,'SELECT role,count(*) AS n FROM users GROUP BY role'),
    stmt(db,`SELECT u.name AS userName,a.topic_title AS topicTitle,a.accent,a.speed,
      a.score,a.total,a.completed_at AS completedAt FROM attempts a JOIN users u ON u.id=a.user_id
      ORDER BY a.completed_at DESC,a.rowid DESC LIMIT 10`)
  ]);
  const totals=Object.fromEntries(counts.results.map(r=>[r.role,r.n]));
  return {admins:totals.admin||0,learners:totals.learner||0,activity:activity.results};
}
