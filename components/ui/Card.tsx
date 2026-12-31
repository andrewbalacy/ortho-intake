interface Props {
  title: string;
  aside?: React.ReactNode; // a count or note beside the title
  className?: string;
  children: React.ReactNode;
}

export default function Card({ title, aside, className = "", children }: Props) {
  return (
    <section className={`card ${className}`}>
      <div className="card-head">
        <h2>{title}</h2>
        {aside && <p>{aside}</p>}
      </div>
      {children}
    </section>
  );
}
