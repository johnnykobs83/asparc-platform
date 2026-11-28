'use client';

import { Notice, PageHeader, Panel } from '../ui';

const TOOL = '/admin/tools/movement';

/** Movement Analysis: opens the phone tool and explains how to get trustworthy angles. */
export function MovementSection() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Movement Analysis"
        description="Film a client on your phone and get joint angles, a skeleton overlay and a 2D graphic of their movement, frame by frame."
        actions={
          <a href={TOOL} className="inline-flex items-center gap-2 rounded-lg bg-royal px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
            Open the analyser →
          </a>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="1 · Film">
          <p className="text-sm text-muted">Record on the phone or choose a clip. Squat, running, landing, single-leg squat, hip hinge or any movement, side-on or front-on.</p>
        </Panel>
        <Panel title="2 · Analyse">
          <p className="text-sm text-muted">AI pose estimation tracks 33 body points in every frame on the phone itself. Knee, hip, trunk, shin and ankle angles, smoothed, with a tracking-quality check.</p>
        </Panel>
        <Panel title="3 · Share">
          <p className="text-sm text-muted">Scrub in slow motion, mark key moments, switch to the ASPARC 2D graphic, then save an image, a replay video or the angles as a spreadsheet.</p>
        </Panel>
      </div>

      <Panel title="Getting angles you can trust">
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li><b>Side-on is the most accurate view.</b> Read the knee, hip and trunk on the side closest to the camera. Joints on the far side are less reliable.</li>
          <li><b>Front-on angles are a screening aid</b> (knee line, pelvis, trunk side lean), not a measurement to report to a decimal.</li>
          <li>Tripod at hip height, square to the movement, 2–4 m away, whole body in frame, good light, one person in shot. Use 60 fps or slow-mo for running and jumping.</li>
          <li>Each result shows a tracking-quality rating. If it says fair or poor, re-film.</li>
        </ul>
        <p className="mt-3 text-xs text-muted">
          Single-camera 2D pose estimation agrees closely with lab motion capture for near-side sagittal knee angles, but errors grow for hidden limbs, the ankle and the frontal plane (Wade et al., PLoS One 2023).
        </p>
      </Panel>

      <Notice>
        Client privacy: the video is analysed on the phone and is not uploaded or stored by ASPARC. Get the client&apos;s consent (a parent or guardian&apos;s for under-18s) before filming. The tool asks you to confirm this. Exports save to your phone, so store them as you would other client records.
      </Notice>

      <Panel title="Put it on your home screen">
        <p className="text-sm text-muted">
          On iPhone, open the analyser in Safari, tap Share, then <b>Add to Home Screen</b>. On Android, open it in Chrome, tap ⋮, then <b>Add to Home screen</b>. It opens like an app, and you stay signed in to the dashboard.
        </p>
      </Panel>
    </div>
  );
}
