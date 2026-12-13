interface SectionHeadingProps {
  title: string;
}

export function SectionHeading({ title }: SectionHeadingProps) {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3 mb-3.5 sm:mb-4">
      <span
        aria-hidden="true"
        className="w-[4px] h-[22px] sm:h-6 bg-[#DDAA18] rounded-full shrink-0"
      />
      <h2 className="text-[#DDAA18] font-extrabold text-[17px] sm:text-xl tracking-wide leading-tight">
        {title}
      </h2>
    </div>
  );
}
