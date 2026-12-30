/* The slow part of the live camera, away from the page, so buttons and the
   picture stay quick: finds the arm, and follows the spot on it. */

import { findBody, type Body, type Pixels } from "./ink.ts";
import { createTracker, type Pose } from "./track.ts";

export type Question =
  | { what: "body"; photo: Pixels; x: number; y: number }
  | { what: "start"; photo: Pixels; pose: Pose }
  | { what: "next"; photo: Pixels };
export type Answer = { body?: Body; pose?: Pose };

const tracker = createTracker();

function answer(question: Question): Answer {
  if (question.what === "next") return { pose: tracker.next(question.photo) };
  if (question.what === "body") return { body: findBody(question.photo, question.x, question.y) };
  const { photo, pose } = question;
  const body = findBody(photo, pose.x, pose.y);
  tracker.start(photo, pose, body.skin);
  return { body, pose };
}

self.onmessage = ({ data }: MessageEvent<Question>) => self.postMessage(answer(data));
