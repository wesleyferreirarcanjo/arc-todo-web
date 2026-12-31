import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchDesignPage } from '../../../lib/api/design';
import { downloadTaskEvidence } from '../../../lib/api/todos';
import type { DiscussionPlace } from '../../../lib/api/discussions';
import type { BlockOf } from './types';

export function Picture({ block, place, taskIds = [] }: {
  block: BlockOf<'picture'>; place: DiscussionPlace; taskIds?: string[];
}) {
  const [image, setImage] = useState('');
  const [page, setPage] = useState('');
  const [failed, setFailed] = useState(false);
  const { orgId, projectId } = place;
  const tasks = taskIds.join();

  useEffect(() => {
    let stopped = false;
    let url = '';
    async function load() {
      if (block.design_page_id) {
        const found = await fetchDesignPage(orgId, projectId, block.design_page_id);
        if (!stopped) setPage(found.name);
        return;
      }
      // Evidence is read through its goal, and the block names only the evidence.
      for (const task of tasks.split(',').filter(Boolean)) {
        const file = await downloadTaskEvidence(orgId, projectId, task, block.evidence_id!).catch(() => null);
        if (!file) continue;
        if (stopped) return;
        url = URL.createObjectURL(file.blob);
        setImage(url);
        return;
      }
      throw new Error('not found');
    }
    load().catch(() => { if (!stopped) setFailed(true); });
    return () => {
      stopped = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [block.design_page_id, block.evidence_id, orgId, projectId, tasks]);

  if (failed) return <p className="discussion-quiet">This picture could not be loaded.</p>;
  if (image) return <img className="discussion-picture" src={image} alt={block.title ?? 'Picture'} />;
  if (page) {
    // ponytail: a design page is linked, not drawn; drawing it needs the design renderer and its components.
    return <p><Link className="text-link" to={`/organizations/${orgId}/projects/${projectId}/design`}>Open “{page}” in Design</Link></p>;
  }
  return <p className="discussion-quiet" aria-busy="true">Loading picture...</p>;
}
