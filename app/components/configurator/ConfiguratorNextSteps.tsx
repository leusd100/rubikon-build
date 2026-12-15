import { Arrow } from '../Arrow';

export function ConfiguratorNextSteps({ steps, besideInquiry }: Readonly<{
  steps?: readonly string[];
  besideInquiry?: boolean;
}>) {
  if (!steps?.length) return null;

  return (
    <div className={besideInquiry ? 'hc-next hc-inquiry-next' : 'hc-next'}>
      <p className="hc-next-title">Що далі, після запиту</p>
      <ol className="hc-next-steps">
        {steps.map((title, index) => (
          <li key={title}>
            <span className="hc-next-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            {title}
          </li>
        ))}
      </ol>
      <a className="hc-next-more" href="#process">Увесь шлях і хто відповідає <Arrow to="down" /></a>
    </div>
  );
}
