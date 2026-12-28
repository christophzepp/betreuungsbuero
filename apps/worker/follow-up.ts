import { followUpWorker, type FollowUpJobs, type FollowUpEffects } from '@betreuungsbuero/application/follow-up';
// Deployment/supervision belongs to AP-11/AP-28; the durable queue is independent of this process.
export const createFollowUpWorker = (jobs: FollowUpJobs, effects: FollowUpEffects) => followUpWorker(jobs, effects);
