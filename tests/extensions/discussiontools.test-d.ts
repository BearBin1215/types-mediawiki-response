/**
 * Type-level assertions for the DiscussionTools opt-in pack, checked against
 * real MediaWiki responses. See `info.test-d.ts` for the assertion recipe.
 */
import { expectTypeOf } from "expect-type";
import type {
  ApiDiscussionToolsComment,
  ApiDiscussionToolsActivityReply,
  ApiDiscussionToolsCommentForDiff,
  ApiDiscussionToolsCompareResponse,
  ApiDiscussionToolsFindCommentResponse,
  ApiDiscussionToolsFoundComment,
  ApiDiscussionToolsGetSubscriptionsResponse,
  ApiDiscussionToolsPageInfoResponse,
  ApiDiscussionToolsPreviewResponse,
  ApiDiscussionToolsSubscribeResponse,
  ApiDiscussionToolsThankResponse,
} from "../../src/extensions/discussiontools";
import type { ExtraKeys } from "../typeutil";
import type { Timestamp } from "../../src";
import activityFixture from "../fixtures/extensions/discussiontoolspageinfo-activity.json";
import compareDisplayNameFixture from "../fixtures/extensions/discussiontoolscompare-displayname.json";
import pageInfoFixture from "../fixtures/extensions/discussiontoolspageinfo.json";
import previewFixture from "../fixtures/extensions/discussiontoolspreview.json";
import findCommentEmptyFixture from "../fixtures/empty.json";

// `discussiontoolspageinfo`: a reply tree with nested `replies`, plus the
// per-comment transclusion map keyed by comment id and name (`false` local,
// `true` unknown source, a string the source page title).
export const pageInfoSample = {
  batchcomplete: true,
  discussiontoolspageinfo: {
    threaditemshtml: [
      {
        id: "h-Audit_topic-20260927183200",
        name: "h-Capaudit-20260927183200",
        level: 0,
        headingLevel: 2,
        type: "heading",
        timestamp: "2026-09-27T18:32:00Z",
        author: "Capaudit",
        html: "<h3>…</h3>",
        othercontent: "<p>Section preamble</p>",
        replies: [
          {
            id: "c-Capaudit-20260927183200-Audit_topic",
            level: 1,
            type: "comment",
            author: "Capaudit",
            timestamp: "2026-09-27T18:32:00Z",
            html: "<p>…</p>",
            replies: [{ id: "c-x", level: 2, type: "comment", replies: [] }],
          },
        ],
      },
    ],
    transcludedfrom: {
      "h-Audit_topic-20260927183200": true,
      "c-Capaudit-20260927183200-Audit_topic": false,
      "c-Transcluded-20260927190000-Other_topic": "Talk:Archive",
    },
  },
} satisfies ApiDiscussionToolsPageInfoResponse;

// `findcomment` returns a list of candidates, with `oldid` nullable.
export const findCommentSample = {
  discussiontoolsfindcomment: [
    {
      id: "h-Audit_topic-20260927183200",
      name: "h-Capaudit-20260927183200",
      title: "Talk:Audit probe source",
      oldid: null,
      matchedby: "name",
      couldredirect: true,
      shouldredirect: true,
    },
  ],
} satisfies ApiDiscussionToolsFindCommentResponse;

// No candidate matched: the module never writes the key, leaving an empty
// object (1.43.11 local capture).
export const findCommentEmptySample = {} satisfies ApiDiscussionToolsFindCommentResponse;

// `discussiontoolspreview` delegates to `action=parse` with a fixed
// `text|modules|jsconfigvars` prop set; parse-only fields such as `categories`
// and `parsetree` are not part of this response.
export const previewSample = {
  discussiontoolspreview: {
    parse: {
      title: "Talk:Main Page",
      pageid: 1424,
      text: '<div class="mw-parser-output">Hello</div>',
      modules: [],
      modulescripts: [],
      modulestyles: ["ext.discussionTools.init.styles"],
      jsconfigvars: { wgDiscussionToolsPageThreads: [] },
    },
  },
} satisfies ApiDiscussionToolsPreviewResponse;
expectTypeOf<
  "categories" extends keyof ApiDiscussionToolsPreviewResponse["discussiontoolspreview"]["parse"]
    ? true
    : false
>().toEqualTypeOf<false>();

export const subscriptionsSample = {
  subscriptions: {
    "h-Capaudit-20260927183200": 1,
    "h-Other_topic-20260927190000": 2,
  },
} satisfies ApiDiscussionToolsGetSubscriptionsResponse;

export const subscribeSample = {
  discussiontoolssubscribe: {
    page: "Talk:Audit probe source",
    commentname: "Audit topic",
    subscribe: false,
  },
} satisfies ApiDiscussionToolsSubscribeResponse;

// `discussiontoolsthank` writes a root-level `result` (same shape as
// `action=thank`), not a module-named key.
export const thankSample = {
  result: { success: 1, recipient: "Capaudit" },
} satisfies ApiDiscussionToolsThankResponse;

export const compareSample = {
  discussiontoolscompare: {
    fromrevid: 835,
    fromtitle: "Linter probe",
    torevid: 836,
    totitle: "Linter probe 2",
    removedcomments: [
      {
        id: "c-Capaudit-20260927183200",
        type: "comment",
        level: 1,
        replies: [],
        timestamp: "20260927183200",
        author: "Capaudit",
        headingId: "h-Audit_topic-20260927183200",
        subscribableHeadingId: "h-Audit_topic-20260927183200",
      },
    ],
    addedcomments: [
      {
        id: "c-Capaudit-20260927184000",
        type: "comment",
        level: 1,
        replies: [],
        timestamp: "20260927184000",
        author: "Capaudit",
        headingId: "h-Audit_topic-20260927183200",
        subscribableHeadingId: null,
      },
    ],
  },
} satisfies ApiDiscussionToolsCompareResponse;

// `replies` is recursive, and `name`/`author` only appear at some levels.
expectTypeOf<ApiDiscussionToolsComment>()
  .toHaveProperty("replies")
  .toEqualTypeOf<ApiDiscussionToolsComment[] | undefined>();
expectTypeOf<ApiDiscussionToolsComment>()
  .toHaveProperty("headingLevel")
  .toEqualTypeOf<number | null | undefined>();
// `subscriptions` is keyed by comment name and holds `0`/`1`/`2`, not booleans.
expectTypeOf<ApiDiscussionToolsGetSubscriptionsResponse["subscriptions"]>().toEqualTypeOf<
  Record<string, number>
>();

// The candidate list is absent when the lookup matched nothing.
expectTypeOf<ApiDiscussionToolsFindCommentResponse>()
  .toHaveProperty("discussiontoolsfindcomment")
  .toEqualTypeOf<ApiDiscussionToolsFoundComment[] | undefined>();

// The captured miss is `{}`: no envelope key is written either. The shared
// empty fixture is also used by successful no-payload actions.
expectTypeOf<keyof typeof findCommentEmptyFixture>().toEqualTypeOf<never>();

// --- real fixture (fixtures/extensions/discussiontoolspageinfo.json) ---

// The captured topic carries a nested reply; `transcludedfrom` lists every
// thread id at `false` (all local content).
expectTypeOf(pageInfoFixture.discussiontoolspageinfo.threaditemshtml).toExtend<unknown[]>();
expectTypeOf<
  ExtraKeys<
    NonNullable<(typeof pageInfoFixture.discussiontoolspageinfo.threaditemshtml)[number]>,
    keyof ApiDiscussionToolsComment
  >
>().toEqualTypeOf<never>();

// Real fixtures for the corrected response shapes.
expectTypeOf<
  ExtraKeys<typeof previewFixture, keyof ApiDiscussionToolsPreviewResponse>
>().toEqualTypeOf<never>();
expectTypeOf<
  ExtraKeys<
    typeof previewFixture.discussiontoolspreview.parse,
    keyof ApiDiscussionToolsPreviewResponse["discussiontoolspreview"]["parse"]
  >
>().toEqualTypeOf<never>();
expectTypeOf<
  ExtraKeys<typeof compareDisplayNameFixture, keyof ApiDiscussionToolsCompareResponse>
>().toEqualTypeOf<never>();
expectTypeOf<
  ExtraKeys<
    NonNullable<(typeof compareDisplayNameFixture.discussiontoolscompare.addedcomments)[number]>,
    keyof ApiDiscussionToolsCommentForDiff
  >
>().toEqualTypeOf<never>();
expectTypeOf<
  (typeof compareDisplayNameFixture.discussiontoolscompare.addedcomments)[number]["displayName"]
>().toEqualTypeOf<string>();
expectTypeOf<
  ExtraKeys<
    NonNullable<
      NonNullable<
        (typeof pageInfoFixture.discussiontoolspageinfo.threaditemshtml)[number]
      >["replies"]
    >[number],
    keyof ApiDiscussionToolsComment
  >
>().toEqualTypeOf<never>();
expectTypeOf<
  ExtraKeys<
    typeof pageInfoFixture.discussiontoolspageinfo,
    keyof ApiDiscussionToolsPageInfoResponse["discussiontoolspageinfo"]
  >
>().toEqualTypeOf<never>();

// `threaditemsflags=activity` (@1.45/@1.46), captured on 1.46 with comments
// from two authors: headings carry the activity counts and the most recent /
// earliest reply (a comment item without its `replies`).
expectTypeOf<ApiDiscussionToolsComment>()
  .toHaveProperty("commentCount")
  .toEqualTypeOf<number | undefined>();
expectTypeOf<ApiDiscussionToolsComment>()
  .toHaveProperty("authorCount")
  .toEqualTypeOf<number | undefined>();
expectTypeOf<ApiDiscussionToolsComment>()
  .toHaveProperty("latestReplyTimestamp")
  .toEqualTypeOf<Timestamp | null | undefined>();
expectTypeOf<ApiDiscussionToolsComment>()
  .toHaveProperty("latestReply")
  .toEqualTypeOf<ApiDiscussionToolsActivityReply | null | undefined>();
expectTypeOf<
  "replies" extends keyof ApiDiscussionToolsActivityReply ? true : false
>().toEqualTypeOf<false>();
expectTypeOf<
  ExtraKeys<typeof activityFixture, keyof ApiDiscussionToolsPageInfoResponse>
>().toEqualTypeOf<never>();
expectTypeOf<
  ExtraKeys<
    NonNullable<(typeof activityFixture.discussiontoolspageinfo.threaditemshtml)[number]>,
    keyof ApiDiscussionToolsComment
  >
>().toEqualTypeOf<never>();
