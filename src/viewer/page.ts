/*
  The rendered document, as the parts of the viewer see it. They call `odr.*`
  in it, and know nothing of the frame around it. The types are those that the
  core states for its pages.
*/
import type {
  AnnotationChangeDetail,
  AnnotationToolChangeDetail,
  CellsStaleDetail,
  DrawingToolChangeDetail,
  EditChangeDetail,
  EditModeChangeDetail,
  EditRefusedDetail,
  LinkPressDetail,
  Odr,
  OdrAnnotation,
  OdrEditing,
  OdrPresentation,
  PageCapabilities,
  PageChangeDetail,
  PresentationChangeDetail,
  SearchChangeDetail,
  SelectionStyle,
} from '@opendocument/odr-core/page';

export type {
  AnnotationTool,
  DrawingTool,
  EditGesture,
  FormatKey,
  FormatStyle,
  InsertImageRequest,
  PageCapabilities,
  ReadingPosition,
  SearchChangeDetail,
  SelectionStyle,
  Stamp,
  ToggleProperty,
} from '@opendocument/odr-core/page';

type Call = (...args: never[]) => unknown;

/** The calls of `T`, each under its name after `Prefix`. */
type CallsOf<T, Prefix extends string> = {
  [K in keyof T & string as NonNullable<T[K]> extends Call ? `${Prefix}${K}` : never]: Extract<T[K], Call>;
};

/** The calls of a page, by the name after `odr.`. */
export type PageCalls = CallsOf<Odr, ''> &
  CallsOf<OdrEditing, 'editing.'> &
  CallsOf<OdrAnnotation, 'annotation.'> &
  CallsOf<OdrPresentation, 'presentation.'>;

type Args<N extends keyof PageCalls> = Parameters<PageCalls[N]>;
export type Answer<N extends keyof PageCalls> = Awaited<ReturnType<PageCalls[N]>>;

export interface Page {
  /** Calls `odr.<name>`, without an answer. */
  call<N extends keyof PageCalls>(name: N, ...args: Args<N>): void;
  /** Calls `odr.<name>` for its answer. Fails where the document closes first. */
  ask<N extends keyof PageCalls>(name: N, ...args: Args<N>): Promise<Answer<N>>;
  focus(): void;
}

/** What a page tells by itself, by the name after `odr.on`. */
interface PageEvents {
  ready: PageCapabilities;
  zoomChange: { zoom: number };
  editModeChange: EditModeChangeDetail;
  editChange: EditChangeDetail;
  pageChange: PageChangeDetail;
  editRefused: EditRefusedDetail;
  annotationRefused: unknown;
  presentationChange: PresentationChangeDetail;
  textScaleChange: number;
  annotationToolChange: AnnotationToolChangeDetail;
  drawingToolChange: DrawingToolChangeDetail;
  cellsStale: CellsStaleDetail;
  selectionChange: SelectionStyle;
  searchChange: SearchChangeDetail;
  annotationChange: AnnotationChangeDetail;
  linkPress: LinkPressDetail;
  error: { code: number; message: string };
}

export type PageEvent = { [T in keyof PageEvents]: { type: T; detail: PageEvents[T] } }[keyof PageEvents];
