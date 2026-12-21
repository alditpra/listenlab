import { questionInfo, skills } from './practice.js';

export function listeningCue(topic) {
  const focus=topic.quiz.find(q=>q.focus) || topic.quiz[0];
  if (!focus) return 'Simak rekaman sampai selesai.';
  return skills[questionInfo(focus,0).skill][1];
}
