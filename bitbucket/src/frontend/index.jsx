import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, LoadingButton, Lozenge, Radio, RadioGroup,
  SectionMessage, Spinner, Stack, Strong, Text, Label, TextArea,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { t } from './messages.js';

function ApproverRow({ a }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Text>{a.name}</Text>
      <Lozenge appearance={a.passed ? 'success' : 'moved'}>{a.passed ? t('passedLozenge') : t('pendingLozenge')}</Lozenge>
    </Inline>
  );
}

// One question per page, so nothing appears below the reviewer while they read. Later questions are
// still being written in the background; "Next" waits for them with a spinner.
function Quiz({ questions, onDone }) {
  const [answers, setAnswers] = useState({});
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const total = questions.length;
  const q = questions[page];
  const last = page === total - 1;
  const answered = q && answers[q.id] !== undefined;
  const complete = questions.every((x) => x && answers[x.id] !== undefined);

  const submit = async () => {
    setBusy(true);
    try {
      onDone(await invoke('submitAnswers', { answers }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.200">
      <Text size="small">{t('progress', { n: page + 1, total })}</Text>
      {q ? (
        <Stack space="space.050" key={q.id}>
          <Label labelFor={q.id}>{q.prompt}</Label>
          {q.file ? <Text size="small">{t('fileHint', { file: q.file })}</Text> : null}
          <RadioGroup
            name={q.id}
            options={q.options.map((o, idx) => ({ name: q.id, value: String(idx), label: o }))}
            value={answers[q.id] === undefined ? undefined : String(answers[q.id])}
            onChange={(e) => setAnswers({ ...answers, [q.id]: Number(e.target.value) })}
          />
        </Stack>
      ) : (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" />
          <Text>{t('writingNext', { n: page + 1 })}</Text>
        </Inline>
      )}
      <Inline space="space.100" alignBlock="center" spread="space-between">
        {page > 0 ? <Button onClick={() => setPage(page - 1)}>{t('back')}</Button> : <Box />}
        {last ? (
          <LoadingButton appearance="primary" isLoading={busy} isDisabled={!complete} onClick={submit}>
            {t('submit')}
          </LoadingButton>
        ) : (
          <Button appearance="primary" isDisabled={!answered} onClick={() => setPage(page + 1)}>
            {t('next')}
          </Button>
        )}
      </Inline>
    </Stack>
  );
}

function JiraNote({ jira }) {
  if (!jira) return null;
  if (jira.stored?.length) return <Text size="small">{t('jiraStored', { keys: jira.stored.join(', ') })}</Text>;
  if (jira.missing?.length) return <Text size="small">{t('jiraMissing', { keys: jira.missing.join(', ') })}</Text>;
  if (jira.error === 'not-paired') return <Text size="small">{t('jiraNotPaired')}</Text>;
  if (jira.error === 'no-issue') return <Text size="small">{t('jiraNoIssue')}</Text>;
  return <Text size="small">{t('jiraFailed', { error: jira.error })}</Text>;
}

function Result({ result, onRetry }) {
  if (result.passed) {
    return (
      <SectionMessage appearance="success" title={t('passedTitle')}>
        <Text>{result.message}</Text>
        <Text size="small">{t('evidence', { digest: result.digest?.slice(0, 16) })}</Text>
        <JiraNote jira={result.jira} />
      </SectionMessage>
    );
  }
  const wrong = result.results.filter((r) => !r.correct);
  return (
    <SectionMessage appearance="warning" title={t('failedTitle')}>
      <Stack space="space.100">
        <Text>{result.message}</Text>
        {result.reviewFiles?.length ? <Text>{t('reviewThese', { files: result.reviewFiles.join(', ') })}</Text> : null}
        {wrong.map((r) => (
          <Stack space="space.0" key={r.id}>
            {r.prompt ? <Text size="small">{r.prompt}</Text> : null}
            <Text>
              <Strong>{t('correctWas', { answer: r.correctOption })}</Strong>
            </Text>
            {r.explanation ? <Text size="small">{r.explanation}</Text> : null}
          </Stack>
        ))}
        <JiraNote jira={result.jira} />
        {result.attemptsLeft > 0 ? (
          <Button onClick={onRetry}>{t('tryAgain')}</Button>
        ) : (
          <Text>{t('locked')}</Text>
        )}
      </Stack>
    </SectionMessage>
  );
}

const MIN_REASON = 20;

// Break glass: for the people the policy names, a documented way past the gate (a production
// incident, the only reviewer away). Hidden behind a subtle button so it is never the easy path.
function BreakGlass({ onDone }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!open) {
    return (
      <Inline>
        <Button appearance="subtle" spacing="compact" onClick={() => setOpen(true)}>{t('breakGlass')}</Button>
      </Inline>
    );
  }
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await invoke('breakGlass', { reason });
      if (r.error) setError(t(`breakGlassError_${r.error}`));
      else onDone(r);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SectionMessage appearance="warning" title={t('breakGlassTitle')}>
      <Stack space="space.100">
        <Text>{t('breakGlassIntro')}</Text>
        <Label labelFor="break-glass-reason">{t('breakGlassReason')}</Label>
        <TextArea id="break-glass-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        {error ? <Text>{error}</Text> : null}
        <Inline space="space.100" spread="space-between">
          <Button appearance="subtle" onClick={() => setOpen(false)}>{t('cancel')}</Button>
          <LoadingButton appearance="warning" isLoading={busy} isDisabled={reason.trim().length < MIN_REASON} onClick={submit}>
            {t('breakGlassConfirm')}
          </LoadingButton>
        </Inline>
      </Stack>
    </SectionMessage>
  );
}

const POLL_MS = 10000;

const App = () => {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [questions, setQuestions] = useState(null);
  const [result, setResult] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState(null);
  const [overrideResult, setOverrideResult] = useState(null);

  // Ask for every slot that is still empty, in parallel, and drop each question in as it arrives.
  const fillMissing = (slots) => {
    (slots || []).forEach((q, index) => {
      if (q) return;
      invoke('nextQuestion', { index })
        .then((r) => {
          if (r?.question) setQuestions((cur) => (cur ? cur.map((x, i) => (i === r.index ? r.question : x)) : cur));
          else if (r?.error === 'stale') setNotice(t('stale'));
        })
        .catch((e) => setError(e.message || String(e)));
    });
  };

  const load = async ({ silent = false } = {}) => {
    if (!silent) setError(null);
    try {
      const s = await invoke('getState');
      setState(s);
      // A background refresh must never replace a quiz the reviewer is answering.
      if (!silent) {
        setQuestions(s.me.openQuestions);
        fillMissing(s.me.openQuestions);
      }
    } catch (e) {
      if (!silent) setError(e.message || String(e));
    }
  };
  useEffect(() => {
    load();
  }, []);

  // Approvals happen outside the panel, so poll quietly to pick them up without a manual refresh.
  const quizOpen = Boolean(questions) || generating;
  useEffect(() => {
    if (quizOpen) return undefined;
    const id = setInterval(() => load({ silent: true }), POLL_MS);
    return () => clearInterval(id);
  }, [quizOpen]);

  const start = async () => {
    setGenerating(true);
    setResult(null);
    setNotice(null);
    try {
      const r = await invoke('startCheck');
      if (r.error === 'monthly-limit') setNotice(t('monthlyLimit', { limit: r.limit }));
      else if (r.error) setNotice(t(r.error === 'budget' ? 'budget' : r.error === 'locked' ? 'locked' : 'stale'));
      else {
        setQuestions(r.questions);
        fillMissing(r.questions);
      }
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setGenerating(false);
    }
  };

  const done = async (r) => {
    if (r.error) {
      setNotice(t(r.error === 'incomplete' ? 'waitForAll' : 'stale'));
      if (r.error === 'incomplete') return;
      setQuestions(null);
      return;
    }
    setResult(r);
    setQuestions(null);
    await load();
  };

  if (error) return <SectionMessage appearance="error"><Text>{t('loadError', { error })}</Text></SectionMessage>;
  if (!state) return <Inline space="space.100"><Spinner /><Text>{t('loading')}</Text></Inline>;
  if (!state.required) return <Text>{t('notRequired', { reason: state.reason })}</Text>;

  const me = state.me;
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Inline space="space.100" alignBlock="center">
          <Heading size="small">{t('required')}</Heading>
          {state.agent ? <Lozenge appearance="new">{t('agentBadge', { agent: state.agent })}</Lozenge> : null}
        </Inline>
        <Text>{t('why', { reason: state.reason })}</Text>
        <Text size="small">{t('policy', { source: state.policySource, commit: state.headCommit })}</Text>
        {state.issueKeys?.length ? <Text size="small">{t('linkedIssue', { keys: state.issueKeys.join(', ') })}</Text> : null}
      </Stack>

      <Box>
        <Text><Strong>{t('approversTitle')}</Strong></Text>
        {state.approvers.length ? state.approvers.map((a) => <ApproverRow key={a.accountId} a={a} />) : <Text>{t('noApprovers')}</Text>}
        {state.verdict.success && !state.override ? <Text>{t('mergeOk')}</Text> : null}
      </Box>

      {state.override ? (
        <SectionMessage appearance="warning" title={t('overrideActiveTitle', { name: state.override.by })}>
          <Text>{t('overrideActive', { reason: state.override.reason, commit: state.override.commit })}</Text>
        </SectionMessage>
      ) : null}
      {overrideResult ? <JiraNote jira={overrideResult.jira} /> : null}

      {notice ? <SectionMessage appearance="information"><Text>{notice}</Text></SectionMessage> : null}
      {result ? <Result result={result} onRetry={start} /> : null}

      {me.isAuthor ? (
        <Text>{t('youAreAuthor')}</Text>
      ) : me.passed ? (
        !result ? <SectionMessage appearance="success"><Text>{t('youPassed', { commit: state.headCommit })}</Text></SectionMessage> : null
      ) : questions ? (
        <Quiz questions={questions} onDone={done} />
      ) : !result ? (
        me.attemptsLeft > 0 ? (
          <Stack space="space.100">
            <LoadingButton appearance="primary" isLoading={generating} onClick={start}>
              {generating ? t('generating') : t('start', { count: state.questionCount })}
            </LoadingButton>
            <Text size="small">{t('attemptsLeft', { count: me.attemptsLeft })}</Text>
          </Stack>
        ) : (
          <Text>{t('locked')}</Text>
        )
      ) : null}
      {me.canOverride && !state.verdict.success && !questions ? (
        <BreakGlass onDone={async (r) => { setOverrideResult(r); await load(); }} />
      ) : null}
      <Button appearance="subtle" onClick={() => load()}>{t('reload')}</Button>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
