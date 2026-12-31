// Always on screen: a strip above the patient on phones, a label in the header elsewhere.
export default function SyntheticLabel({ strip = false }: { strip?: boolean }) {
  return strip ? (
    <section className="synthetic-strip" aria-label="Data notice">
      Synthetic data. Not for clinical use.
    </section>
  ) : (
    <p className="synthetic-label">Synthetic data</p>
  );
}
