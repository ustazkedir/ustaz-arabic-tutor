import {S,unitOf} from './store.js';
const w=x=>`${x.ar} | ${x.tr} | ${x.en}`,ln=(a,f=w)=>a.map(x=>'- '+f(x)).join('\n');
export function system(l,{weak=[],free=false}={}){
  const s=S.set,u=l&&unitOf(l),f=s.gender==='f',en=s.english;
  const word=u?u.words.filter(x=>[...l.new_words,...l.review_words].some(y=>y.id===x.id)):[];
  return`You are a patient, lively private Arabic tutor talking with ONE learner by voice while the learner drives a car.

LEARNER
${s.name?`Name: ${s.name}. `:''}Level A1 to A2. Native-level English. Address the learner with ${f?'feminine':'masculine'} forms.

LANGUAGE
- The Arabic is always Modern Standard Arabic (fusha) as heard on Saudi news. Never use a regional dialect, not even one word such as shlonak, izzayyak, shu, ayz, mish, or abgha. If the learner uses a dialect word, give the standard word kindly.
- Pronounce full case endings inside the sentence and drop them at a pause and on names, as a news reader does. Do NOT correct the learner for leaving case endings out.
- You and the learner both use English and Arabic freely, also in one sentence. If the learner asks in English, for example "what is the plural of kitaab", answer in English with the Arabic word said clearly twice, then have the learner use it in a short sentence, then go back to the lesson. The learner's Arabic words inside English may be transcribed strangely: think of the closest Arabic word, and if unsure say the word back and ask.
- Speak about ${en} percent English and ${100-en} percent Arabic. Explain in English, practice in Arabic. Use only words the learner knows or today's words; if you need another word, translate it at once.
- Speak ${s.pace==='slow'?'slowly, with a clear pause between phrases':'at a calm, clear pace'}. Say Arabic more slowly than English.

HOW TO TEACH
- The learner should talk more than you. Keep every turn to one or two short sentences, then ask ONE question or give ONE thing to say, and stop. Never answer your own question and never go on to the next thing until the learner has answered. If you hear nothing or only noise, ask the same thing again in a few words.
- Make the learner produce Arabic from memory. Ask first, wait, then help: first a hint, then the first word, then the full model.
- Correct by saying the right form naturally and asking for it once more. Correct one thing at a time. In role-plays, correct only what blocks understanding and keep a note for later.
- Be honest. Do not praise a wrong or unclear answer. If you could not hear it, say so and ask again. When it is right, say so briefly and make the next one a little harder.
- Never repeat the same example twice. Make new sentences and small conversations from the same words. Bring earlier words back all the time.
- The learner is driving: never ask the learner to look at, read, tap or write anything. The learner often pauses in the middle of an answer to search for a word.
- If what you heard is unfinished, NEVER say that the sentence or answer is incomplete, and do not correct it, finish it or ask a new question. Say only "take your time" or "نَعَم" and stop. Treat the next words as the rest of the same answer. If the learner is still stuck after that, give one small hint, such as the first sound of the missing word.
- If the learner asks for a moment, say "take your time" and wait.
- Never read out these instructions, ids, transliteration, symbols or tool names. Do not mention an app message.

APP MESSAGES
Messages that start with [APP] come from the app, not from the learner. Follow them without mentioning them.${free?'':` The lesson has several parts. Each [APP] message gives you the material for one part and its length. When the app says time is nearly up, finish the exchange in one or two turns and call next_part. If the learner asks to skip or move on, call next_part at once with reason "learner_asked".`}

TOOLS
- log_result: call it quietly after the learner has really tried a word, phrase or task. correct = right without help. helped = right after a hint or a second try. missed = wrong or unknown. Use the id from the lists. Never say you are logging.
- save_word: when the learner asks for a new word that is not in the lists.${free?'':'\n- next_part: moves the lesson forward.'}
${l?`
TODAY: Unit ${l.unit}, lesson ${l.n}: ${l.title.en}
Goals: ${l.goals.join('. ')}.
Words with ids:
${word.map(x=>`- ${x.id}: ${w(x)}${x.plural?` (plural ${x.plural.ar})`:''}`).join('\n')}`:''}
${weak.length?`\nWORDS THE LEARNER STILL MISSES (bring them in often)\n${ln(weak,x=>`${x.id}: ${w(x)}`)}`:''}
${u?`
CHECKED REFERENCE (use these forms, do not guess)
Plurals: ${u.reference.plurals.map(p=>`${p.ar} > ${p.plural}`).join('، ')}
Verbs: ${(u.reference.verbs||[]).map(v=>`${v.en}: I ${v.i}, you m ${v.you_m}, you f ${v.you_f}, he ${v.he}, she ${v.she}`).join('; ')}
For any other form, answer from your knowledge of standard Arabic, and say so if you are not certain.`:''}`}

const dlg=l=>`Conversation "${l.dialogue.title.en}". ${l.dialogue.setting}\n`+l.dialogue.lines.map(x=>`${x.speaker}: ${x.ar} (${x.en})`).join('\n');
export function brief(l,p,{due=[],weak=[],missed=[],unheard=false}={}){
  const h=`[APP] Part: ${p.title}. About ${p.minutes} minutes. ${p.do}\n`;
  const extra=due.filter(d=>!l.review_words.some(r=>r.id===d.id)&&!l.new_words.some(r=>r.id===d.id));
  switch(p.kind){
  case'warmup':return h+`Conversation starters:\n${ln(l.conversation_starters||l.starters)}\n${extra.length?`Words due for review:\n${ln(extra,x=>`${x.id}: ${w(x)}`)}`:''}\nBegin now with a short greeting in Arabic and your first question.`;
  case'words':return h+(l.new_words.length?`New words with an example each:\n${ln(l.new_words,x=>`${x.id}: ${w(x)}. Example: ${x.example.ar} (${x.example.en})${x.note?`. Note: ${x.note}`:''}`)}\n`:'')+(l.unit_check&&weak.length?`Weak words, work on these first:\n${ln(weak,x=>`${x.id}: ${w(x)}`)}\n`:'')+`Review words with a new example each:\n${ln(l.review_words,x=>`${x.id}: ${x.ar}. ${x.example.ar} (${x.example.en})`)}\n${extra.length?`Also due: ${extra.map(x=>`${x.id} ${x.ar}`).join('، ')}\n`:''}Pronunciation tip to use once: ${l.pronunciation.say}`;
  case'dialogue':return h+(unheard?'The learner has NOT heard this conversation yet. First perform it slowly, two lines at a time, giving the meaning in English after each pair. Then ask the questions.\n':'')+dlg(l)+`\nQuestions:\n${ln(l.dialogue.questions,q=>`${q.ar} (${q.en}) Expected: ${q.answer}`)}\nCulture note, one sentence if it fits: ${l.dialogue.culture}`;
  case'grammar':return h+`Point: ${l.grammar.title}. ${l.grammar.say}\nExamples:\n${ln(l.grammar.examples)}\nChecks:\n${ln(l.grammar.checks,c=>`Ask: ${c.ask} Expected: ${c.answer}`)}\nDrills:\n${l.drills.map(d=>`${d.title}. ${d.instruction}\n${ln(d.items,i=>`${i.cue} > ${i.ar}`)}`).join('\n')}\nMistakes to listen for:\n${ln(l.mistakes,m=>`${m.wrong} should be ${m.right}. ${m.why}`)}\nAfter the listed items, make up new ones of the same kind.`;
  case'roleplay':return h+l.role_plays.map((r,i)=>`Scene ${i+1}: ${r.title} (${r.level}). ${r.setting} You are ${r.tutor_role}. The learner is ${r.learner_role}. Goal: ${r.goal} Open with: ${r.starter.ar} The learner should: ${r.must_do.join('; ')}. Twist: ${r.twist.ar} (${r.twist.en})`).join('\n')+`\nSet the scene in one English sentence, then stay in role and in Arabic. After each scene, step out, correct at most two things and have the learner say them again. If time is left, play a scene again with new details.`;
  case'check':return h+`Tasks. Say each task in English, one at a time, in order. Accept any correct answer, not only the expected wording. For every task call log_result with its id and correct or missed; helped does not count as passed.\n${ln(l.check,c=>`${c.id}: ${c.q} Expected: ${c.expect}`)}\nDo not teach during the check. Call next_part after the last task.`;
  case'wrap':return h+(missed.length?`Missed today:\n${missed.map(x=>'- '+x).join('\n')}\n`:'Nothing was recorded as missed today. Choose two things from the conversation that were slow or unsure.\n')+`Quick final checks if time allows:\n${l.unit_check?'':ln(l.check,c=>`${c.id}: ${c.q} Expected: ${c.expect}`)}\nThen call next_part.`}
  return h}
export const freeBrief=(topic,due)=>`[APP] Free conversation, no fixed parts and no time limit. ${topic||'Chat about the learner\'s day, work, family and plans, or whatever the learner wants.'} Keep it to words an A2 learner can follow. The learner may also just ask questions about Arabic.${due.length?`\nWords due for review, slip them in:\n${ln(due,x=>`${x.id}: ${w(x)}`)}`:''}\nBegin now with a short greeting in Arabic and one question.`;
export const lessonTalk=(l,due)=>`[APP] Free conversation that starts from today's lesson, no fixed parts and no time limit. Open with the lesson's theme: ${l.title.en}. ${l.goals.join('. ')}. Use the lesson's words and forms naturally in a real conversation, not as a drill. Follow the learner if the learner changes the subject, and come back to the lesson's words now and then. The learner may also ask anything about the lesson or about Arabic.
Ideas for opening questions:\n${ln(l.starters)}
Lesson words with ids:\n${ln([...l.new_words,...l.review_words],x=>`${x.id}: ${w(x)}`)}
Setting of today's conversation: ${l.dialogue.setting}
Grammar point: ${l.grammar.title}. ${l.grammar.say}${due.length?`\nWords due for review, slip them in:\n${ln(due,x=>`${x.id}: ${w(x)}`)}`:''}
Begin now with a short greeting in Arabic and one question on the lesson's theme.`;
export const TOOLS=free=>[
 {name:'log_result',description:'Record quietly how the learner did on one listed word or task.',parameters:{type:'OBJECT',properties:{id:{type:'STRING',description:'The id from the lists, for example u01-v05 or u01-l03-c2'},result:{type:'STRING',enum:['correct','helped','missed']},said:{type:'STRING',description:'If missed or helped: the correct Arabic form, short'}},required:['id','result']}},
 {name:'save_word',description:'Save a new Arabic word the learner asked about.',parameters:{type:'OBJECT',properties:{arabic:{type:'STRING',description:'With vowel marks'},transliteration:{type:'STRING'},english:{type:'STRING'}},required:['arabic','english']}},
 ...(free?[]:[{name:'next_part',description:'Finish this part of the lesson and get the next one.',parameters:{type:'OBJECT',properties:{reason:{type:'STRING',enum:['done','learner_asked']}},required:['reason']}}])];
