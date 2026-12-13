import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, Link, Lozenge, SectionMessage, Spinner, Stack, Strong, Text, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { t, formatDate, formatList } from './messages.js';

const STATUS_APPEARANCE = { verified: 'success', unverified: 'moved', overridden: 'moved', tampered: 'removed', none: 'default' };
const short = (hash) => (hash || '').slice(0, 7);

const cardStyle = xcss({
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'border.radius',
  padding: 'space.150',
});

function PullRequestRow({ pr }) {
  const title = t('prLine', { id: pr.pullRequest?.id, commit: short(pr.commit) });
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        {pr.pullRequest?.url ? <Link href={pr.pullRequest.url} openNewTab>{title}</Link> : <Text>{title}</Text>}
        <Lozenge appearance={pr.verified ? 'success' : 'moved'}>
          {pr.verified ? t('status_verified') : pr.overridden ? t('status_overridden') : t('status_unverified')}
        </Lozenge>
      </Inline>
      <Text size="small">
        {pr.verified
          ? t('prVerified', { names: formatList(pr.passedBy) })
          : pr.overridden
            ? t('prOverridden', { names: formatList(pr.overriddenBy), reason: pr.overrideReason })
            : t('prUnverified', { failed: pr.failedAttempts })}
        {pr.agent ? ` · ${t('writtenBy', { agent: pr.agent })}` : ''}
      </Text>
    </Stack>
  );
}

function OverrideRecord({ r }) {
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.100">
        <Inline>
          <Lozenge appearance="moved" isBold>{t('override')}</Lozenge>
        </Inline>
        <Text size="small">{t('overrideLine', { actor: r.reviewer, date: formatDate(r.at) })}</Text>
        <Text>{t('overrideReason', { reason: r.justification })}</Text>
        <Text size="small">
          {t('prLine', { id: r.pullRequest?.id, commit: short(r.commit) })}
          {' · '}
          {r.integrity === 'intact' ? t('integrityOk') : t('integrityBad')}
        </Text>
      </Stack>
    </Box>
  );
}

function Record({ r }) {
  const [open, setOpen] = useState(false);
  if (r.kind === 'override') return <OverrideRecord r={r} />;
  return (
    <Box xcss={cardStyle}>
      <Stack space="space.100">
        <Inline>
          <Lozenge appearance={r.passed ? 'success' : 'removed'}>{r.passed ? t('passed') : t('failed')}</Lozenge>
        </Inline>
        <Text size="small">
            {t('recordLine', {
              reviewer: r.reviewer,
              score: t('score', r.score || { right: 0, total: 0 }),
              attempt: r.attempt,
              date: formatDate(r.at),
            })}
        </Text>
        <Text size="small">
          {t('prLine', { id: r.pullRequest?.id, commit: short(r.commit) })}
          {' · '}
          {r.integrity === 'intact' ? t('integrityOk') : t('integrityBad')}
        </Text>
        <Inline>
          <Button appearance="subtle" spacing="compact" onClick={() => setOpen(!open)}>
            {open ? t('hideQuestions') : t('showQuestions')}
          </Button>
        </Inline>
        {open && (
          <Stack space="space.100">
            {r.questions.map((q, i) => (
              <Stack key={i} space="space.025">
                <Text><Strong>{t('question', { text: q.question })}</Strong></Text>
                <Text size="small">
                  {q.chosenAnswer === null
                    ? t('noAnswer')
                    : q.right
                      ? t('answerRight', { answer: q.chosenAnswer })
                      : t('answerWrong', { answer: q.chosenAnswer, correct: q.correctAnswer })}
                </Text>
              </Stack>
            ))}
            <Text size="small">{t('digest', { digest: r.digest })}</Text>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    invoke('getEvidence')
      .then((d) => (d?.error ? setError(d.error) : setData(d)))
      .catch((e) => setError(e.message || String(e)));
  }, []);

  if (error) return <SectionMessage appearance="error"><Text>{t('loadError', { error })}</Text></SectionMessage>;
  if (!data) return <Inline space="space.100" alignBlock="center"><Spinner size="small" /><Text>{t('loading')}</Text></Inline>;

  const { summary, pullRequests, records } = data;
  if (summary.status === 'none') return <Text>{t('none')}</Text>;

  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={STATUS_APPEARANCE[summary.status]} isBold>{t(`status_${summary.status}`)}</Lozenge>
          <Text size="small">{t('counts', summary)}{summary.overrides ? ` ${t('overrides', summary)}` : ''}</Text>
        </Inline>
        <Text>{t(`verdict_${summary.status}`)}</Text>
      </Stack>
      <Stack space="space.150">
        {pullRequests.map((pr) => <PullRequestRow key={`${pr.repository?.uuid}#${pr.pullRequest?.id}`} pr={pr} />)}
      </Stack>
      <Heading size="xsmall">{t('historyTitle')}</Heading>
      <Stack space="space.100">
        {records.map((r) => <Record key={r.digest} r={r} />)}
      </Stack>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);
