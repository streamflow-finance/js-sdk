import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

function Logomark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="size-[22px] shrink-0 text-fd-primary dark:text-fd-foreground"
    >
      <path
        d="M6.42432 3C3.42855 3 1 5.41805 1 8.39999H17.2C20.1823 8.39999 22.5999 5.98234 22.5999 3L6.42432 3Z"
        fill="currentColor"
      />
      <path
        d="M6.42432 15.6C3.42854 15.6 1 18.0181 1 21H6.39999C9.38232 21 11.8 18.5823 11.8 15.6H6.42432Z"
        fill="currentColor"
      />
      <path
        d="M1 9.29998H17.3574C20.2528 9.29998 22.5999 11.7673 22.5999 14.7H6.2422C3.34678 14.7 1 12.2326 1 9.29998Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function baseOptions(): BaseLayoutProps {
  return {
    githubUrl: "https://github.com/streamflow-finance/js-sdk",
    nav: {
      title: (
        <span className="inline-flex items-center gap-2">
          <Logomark />
          <span className="text-sm font-medium">Streamflow JS SDK</span>
        </span>
      ),
    },
  };
}
