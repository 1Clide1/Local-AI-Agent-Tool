import { useEffect, useState } from 'react';
import type { ModelStatistics as Statistics, ModelTestStatus, Reliability } from '../shared/reliability.js';
import { englishLocale } from '../shared/understanding.js';
import type { Status } from '../shared/types.js';
import { Button, Table } from './ui/index.js';
import { api } from './api.js';

const reached = ({ right, of }: Reliability) => (of === 0 ? <span className="muted">None yet</span> : `${right} of ${of}`);

/** How far a test is, or how it ended. */
function TestNews({ test, onError }: { test: ModelTestStatus; onError: (e: Error) => void }) {
  const { modelId, title, done, of, right, wrong = [], isRunning, problem } = test;
  if (isRunning) {
    return (
      <div className="test-news" role="status">
        <p><b>Testing {modelId}:</b> job {Math.min(done + 1, of)} of {of}, {title}</p>
        <progress value={done} max={of} aria-label="Jobs done" />
        <p className="small muted">Your messages and goals wait until it is done.</p>
        <Button variant="outline" className="small" onClick={() => void api.stopModelTest().catch(onError)}>Stop the test</Button>
      </div>
    );
  }
  return (
    <div className="test-news" role="status">
      <p><b>{modelId}:</b> {problem ? `The test could not go on: ${problem}` : done < of ? `Stopped after ${done} of ${of} jobs, ${right} right` : `${right} of ${of} jobs right`}</p>
      {wrong.length > 0 && <p className="small muted">Went wrong: {wrong.join(', ')}</p>}
    </div>
  );
}

/** How each model did on this computer, in a test and with the goals of agents, also those that have been deleted since. */
export function ModelStatistics({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [list, setList] = useState<Statistics[]>([]);
  const test = status.modelTest;
  // A new or deleted model changes the list, and so does every job of a test.
  const changes = `${status.models.map((m) => m.id).join('|')} ${test?.modelId} ${test?.done} ${test?.isRunning}`;
  useEffect(() => {
    api.modelStatistics().then(setList, onError);
  }, [changes, onError]);
  if (list.length === 0) return null;
  const isBusy = test?.isRunning === true || status.mission !== undefined || status.answering !== undefined || status.model.state === 'starting';
  const start = (id: string) => {
    if (!confirm(`Test ${id} now?\n\nIt gets small jobs in Chat and Agents, and a program checks what comes out. That takes about 5 to 20 minutes, and your messages wait meanwhile. It cannot delete or install anything.`)) return;
    api.testModel(id).catch(onError);
  };
  return (
    <div className="field stack">
      <span>
        Model tests and statistics
        <p className="small muted">A test gives every model the same small jobs, so you know what to trust it with. The goals are your own work with agents. All of it stays when you delete a model.</p>
      </span>
      {test && <TestNews test={test} onError={onError} />}
      <Table className="small model-table statistics">
        <thead>
          <tr><th>Model</th><th>Test</th><th>Coding goals reached</th><th>Other goals reached</th><th>Speed</th><th>Last used here</th><th><span className="visually-hidden">Actions</span></th></tr>
        </thead>
        <tbody>
          {list.map(({ id, isInstalled, tests, coding, other, codingMinutes, tokensPerSecond, lastAt }) => (
            <tr key={id}>
              <td>{id}{!isInstalled && <span className="muted"> (deleted)</span>}</td>
              <td>{tests.of === 0 ? <span className="muted">Not tested</span> : `${tests.right} of ${tests.of} right`}</td>
              <td>{reached(coding)}{codingMinutes !== undefined && <span className="muted">, about {Math.max(1, codingMinutes)} min</span>}</td>
              <td>{reached(other)}</td>
              <td>{tokensPerSecond === undefined ? <span className="muted">Not measured</span> : `${tokensPerSecond} tokens/s`}</td>
              <td className="muted">{lastAt && new Date(lastAt).toLocaleDateString(englishLocale(navigator.language), { dateStyle: 'medium' })}</td>
              <td className="actions">{isInstalled && <Button variant="outline" className="small" aria-label={`Test ${id}`} disabled={isBusy} title={isBusy ? 'Wait until the model is free' : undefined} onClick={() => start(id)}>Test</Button>}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
