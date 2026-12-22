"use client";
export default function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="h-11 rounded-full bg-teak px-6 font-bold text-lime focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teak"
    >
      Print
    </button>
  );
}
