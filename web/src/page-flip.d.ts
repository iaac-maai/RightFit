// page-flip 2.0.7 ships no types: only what pages/Booklet.tsx uses
declare module "page-flip/dist/js/page-flip.module.js" {
  export interface Point { x: number; y: number }
  export class PageFlip {
    constructor(block: HTMLElement, settings: Record<string, number | string | boolean>);
    loadFromHTML(pages: NodeListOf<HTMLElement>): void;
    getPage(index: number): { setDensity(density: "soft" | "hard"): void };
    getCurrentPageIndex(): number;
    getRender(): { render(time: number): void };
    on(event: "flip" | "changeState", then: (e: { data: number | string }) => void): void;
    flipNext(corner: "top" | "bottom"): void;
    flipPrev(corner: "top" | "bottom"): void;
    turnToNextPage(): void;
    turnToPrevPage(): void;
    startUserTouch(at: Point): void;
    userMove(at: Point, touch: boolean): void;
    userStop(at: Point): void;
    destroy(): void;
  }
}
