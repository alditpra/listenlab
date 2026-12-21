import {one,stmt,json,payload,requireThat,isId} from './http.js';
// History belongs only to the active profile. Admin summaries use directory.js.
export async function profiles(db,viewer) {
  if(!viewer) return [];
  const [history,current]=await db.batch([
    stmt(db,`SELECT id,topic_id AS topicId,topic_title AS topicTitle,quiz_version AS quizVersion,
      accent,score,total,speed,completed_at AS completedAt FROM attempts
      WHERE user_id=? ORDER BY completed_at DESC,rowid DESC LIMIT 50`,viewer.id),
    stmt(db,`WITH ranked AS (
      SELECT topic_id,quiz_version,score,total,completed_at,
        ROW_NUMBER() OVER(PARTITION BY topic_id ORDER BY quiz_version DESC,completed_at DESC,rowid DESC) AS rn,
        MAX(score) OVER(PARTITION BY topic_id,quiz_version) AS best,
        COUNT(*) OVER(PARTITION BY topic_id,quiz_version) AS attempts
      FROM attempts WHERE user_id=?)
      SELECT topic_id,quiz_version AS quizVersion,best AS score,total,attempts,score AS lastScore,
        completed_at AS lastPlayedAt FROM ranked WHERE rn=1`,viewer.id)
  ]);
  const progress=Object.fromEntries(current.results.map(({topic_id,...p})=>[topic_id,{...p,completed:true}]));
  return [{...viewer,progress,history:history.results}];
}

// Client IDs make network retries safe. Only original option indices enter the score.
export async function record(req,db,user) {
  const a=await payload(req);
  requireThat(isId(a.id) && isId(a.topicId) && Array.isArray(a.answers) &&
    [0.75,1,1.25].includes(a.speed),422,'Jawaban tidak lengkap.');
  requireThat(user.epoch===a.epoch,409,'Progres sudah diatur ulang. Mulai kuis baru.');
  const old=await one(db,'SELECT id FROM attempts WHERE user_id=? AND id=?',user.id,a.id);
  if(!old) {
    const row=await one(db,"SELECT t.body,t.version,a.body AS accent FROM topics t JOIN accents a ON a.id=json_extract(t.body,'$.accent') WHERE t.id=? AND t.status='published' AND t.audio_id IS NOT NULL",a.topicId);
    requireThat(row && a.quizVersion===row.version,409,'Materi telah berubah. Buka kembali topik untuk mengulang kuis.');
    const topic=JSON.parse(row.body);
    requireThat(topic.quiz.length===a.answers.length && topic.quiz.every((q,i)=>Number.isInteger(a.answers[i]) && a.answers[i]>=0 && a.answers[i]<q.options.length),422,'Pilihan jawaban tidak lengkap.');
    const score=topic.quiz.filter((q,i)=>q.answer===a.answers[i]).length;
    await stmt(db,`INSERT OR IGNORE INTO attempts (user_id,id,topic_id,topic_title,accent,quiz_version,score,total,speed,completed_at)
      SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM topics WHERE id=? AND version=? AND status='published' AND audio_id IS NOT NULL)
      AND EXISTS(SELECT 1 FROM users WHERE id=? AND reset_epoch=?)`,
      user.id,a.id,topic.id,topic.title,JSON.parse(row.accent).label,row.version,score,topic.quiz.length,a.speed,
      new Date().toISOString(),a.topicId,a.quizVersion,user.id,user.epoch).run();
    requireThat(await one(db,'SELECT id FROM attempts WHERE user_id=? AND id=?',user.id,a.id),409,'Materi atau akun sudah diperbarui.');
  }
  const [profile]=await profiles(db,user);
  return json({profile});
}

