import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { requestDetails, requestPlaces, requestResume, requestTalents, type Details, type PlaceIdea } from '../../services/tailor';
import { WIZARD_KEY } from '../../utils/resumeReview';
import { NO_ANSWERS, type Answers, type Place, type Written } from '../../utils/resumeWizard';

/** 1 job, 2 education, 3 places, 4 what they did there, 5 skills, 6 the finished page. */
export type Step = 1 | 2 | 3 | 4 | 5 | 6;

interface Draft {
  step: Step;
  /** Which place step 4 is on. */
  at: number;
  answers: Answers;
  ideas: PlaceIdea[];
  details: Record<string, Details>;
  talents: string[];
  /** Strengths to tap. */
  strengths: string[];
  /** What the ideas and skills were asked for, so that going back asks again only after a change. */
  ideasFor: string;
  talentsFor: string;
  written?: Written;
  cut: string[];
}

const EMPTY: Draft = { step: 1, at: 0, answers: NO_ANSWERS, ideas: [], details: {}, talents: [], strengths: [], ideasFor: '', talentsFor: '', cut: [] };

// Private windows can refuse storage: the wizard then only forgets on a reload
function load(): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(WIZARD_KEY) ?? '{}');
    return { ...EMPTY, ...saved, answers: { ...NO_ANSWERS, ...saved.answers } };
  } catch {
    return EMPTY;
  }
}
export function forgetDraft() {
  try {
    sessionStorage.removeItem(WIZARD_KEY);
  } catch {
    // Nothing was stored
  }
}

type Task = 'places' | 'details' | 'talents' | 'write';

export function useWizard() {
  const { session } = useAuth();
  const [draft, setDraft] = useState(load);
  const [busy, setBusy] = useState<Partial<Record<Task, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<Task, string>>>({});
  const [challenge, setChallenge] = useState(false);
  // Only the newest answer to each kind of request counts
  const latest = useRef<Partial<Record<Task, number>>>({});
  const finished = useRef(false);

  useEffect(() => {
    if (finished.current) return;
    try {
      sessionStorage.setItem(WIZARD_KEY, JSON.stringify(draft));
    } catch {
      // Full or blocked: see load
    }
  }, [draft]);

  const patch = (change: Partial<Draft>) => setDraft((old) => ({ ...old, ...change }));
  const setAnswers = (change: (old: Answers) => Partial<Answers>) =>
    setDraft((old) => ({ ...old, answers: { ...old.answers, ...change(old.answers) } }));
  const setPlace = (id: string, change: (old: Place) => Partial<Place>) =>
    setAnswers(({ places }) => ({ places: places.map((p) => (p.id === id ? { ...p, ...change(p) } : p)) }));

  async function run<T>(task: Task, ask: (session: { accessToken: string; onChallenge: () => void }) => Promise<T>, done: (result: T) => void) {
    if (!session) return setErrors((e) => ({ ...e, [task]: 'Still getting ready. Try again in a moment.' }));
    const turn = (latest.current[task] = (latest.current[task] ?? 0) + 1);
    setBusy((b) => ({ ...b, [task]: true }));
    setErrors((e) => ({ ...e, [task]: undefined }));
    let failure: string | undefined;
    try {
      const result = await ask({ accessToken: session.access_token, onChallenge: () => setChallenge(true) });
      if (latest.current[task] === turn) done(result);
    } catch (error) {
      failure = (error as Error).message;
    }
    if (latest.current[task] !== turn) return;
    setChallenge(false);
    setErrors((e) => ({ ...e, [task]: failure }));
    setBusy((b) => ({ ...b, [task]: false }));
  }

  const { answers, details } = draft;

  /** `more` keeps the ideas on screen and adds others. */
  const loadIdeas = (more = false) => {
    const ideasFor = [answers.goal, answers.level, answers.course, answers.finish].join('|');
    if (!more && ideasFor === draft.ideasFor && draft.ideas.length) return;
    const old = more ? draft.ideas : [];
    if (!more) patch({ ideas: [] });
    run('places', (s) => requestPlaces(answers, old.map((i) => i.label), s), (ideas) => patch({ ideas: [...old, ...ideas], ideasFor }));
  };
  const loadDetails = () => {
    const missing = answers.places.filter((p) => !details[p.id]);
    if (!missing.length) return;
    run('details', (s) => requestDetails(answers, missing, s), (found) =>
      setDraft((old) => ({ ...old, details: { ...old.details, ...Object.fromEntries(found.map((d) => [d.id, d])) } }))
    );
  };
  const loadTalents = () => {
    const talentsFor = [answers.goal, ...answers.places.flatMap((p) => [p.title, ...p.tasks, ...p.tools])].join('|');
    if (talentsFor === draft.talentsFor && draft.talents.length) return;
    run('talents', (s) => requestTalents(answers, s), ({ skills, strengths }) => patch({ talents: skills, strengths, talentsFor }));
  };
  const write = () => {
    patch({ written: undefined, cut: [] });
    run('write', (s) => requestResume(answers, s), (written) => patch({ written, step: 6 }));
  };

  return {
    ...draft, busy, errors, challenge, patch, setAnswers, setPlace, loadIdeas, loadDetails, loadTalents, write,
    /** Call once the resume exists, so the next one starts clean. */
    finish: () => { finished.current = true; forgetDraft(); },
  };
}
