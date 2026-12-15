import { dmytroName, serhiiName } from '../../data/people';
import { SectionHeader } from '../SiteChrome';

const team = [
  {
    name: serhiiName,
    role: 'Засновник / керівник будівельного напряму',
    bio: 'Керує будівельним напрямом. Його практичний досвід охоплює організацію робіт на майданчику, бригади, якість виконання та складні конструктивні вузли.',
  },
  {
    name: dmytroName,
    role: 'Розвиток компанії / робота з клієнтами',
    bio: 'Веде розвиток RUBIKON і роботу з клієнтами. Допомагає перетворити початкову задачу, креслення або наявні матеріали на зрозумілу основу для предметної розмови про роботи.',
  },
];

export function TeamSection() {
  return (
    <section className="team section team-about team-text-only" id="about-team">
      <div className="shell">
        <SectionHeader
          className="team-heading"
          eyebrow="Люди й відповідальність"
          title="Хто стоїть за RUBIKON"
          supporting="Батько й син — дві зони відповідальності: будівельна частина й робота з клієнтами."
        />
        <div className="team-stories" data-motion="">
          {team.map(({ name, role, bio }, index) => (
            <article key={name} className={index === 0 ? 'person-story' : 'person-story person-story-reverse'}>
              <div className="person-info">
                <span>{role}</span>
                <h3>{name}</h3>
                <p>{bio}</p>
              </div>
            </article>
          ))}
          <p className="team-bond"><span>Два покоління — одна відповідальність</span></p>
        </div>
      </div>
    </section>
  );
}
