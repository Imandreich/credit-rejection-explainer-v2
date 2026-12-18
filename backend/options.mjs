export const incomeTypes = {
  Working: 'Работа по найму',
  'Commercial associate': 'Работа в коммерческой организации',
  Businessman: 'Собственный бизнес',
  'State servant': 'Государственная служба',
  'Maternity leave': 'Отпуск по беременности или уходу за ребёнком',
  Pensioner: 'Пенсия',
  Student: 'Учёба, стипендия',
  Unemployed: 'Без работы'
}

export const occupations = {
  Accountants: 'Бухгалтерия',
  'Cleaning staff': 'Клининговый персонал',
  'Cooking staff': 'Кухонный персонал',
  'Core staff': 'Основной персонал',
  Drivers: 'Водители',
  'HR staff': 'Управление персоналом',
  'High skill tech staff': 'Высококвалифицированные технические специалисты',
  'IT staff': 'IT-специалисты',
  Laborers: 'Рабочие',
  'Low-skill Laborers': 'Рабочие без специальной квалификации',
  Managers: 'Руководители',
  'Medicine staff': 'Медицинский персонал',
  'Private service staff': 'Персонал частных услуг',
  'Realty agents': 'Агенты по недвижимости',
  'Sales staff': 'Сотрудники отдела продаж',
  Secretaries: 'Секретари',
  'Security staff': 'Сотрудники охраны',
  'Waiters/barmen staff': 'Персонал ресторанного обслуживания'
}

export const organizations = {
  Bank: 'Банковская сфера',
  Government: 'Государственное учреждение',
  Medicine: 'Медицина',
  School: 'Школьное образование',
  University: 'Высшее образование',
  Construction: 'Строительство',
  Agriculture: 'Сельское хозяйство',
  Restaurant: 'Общественное питание',
  Hotel: 'Гостиничный бизнес',
  Telecom: 'Телекоммуникации',
  Insurance: 'Страхование',
  'Legal Services': 'Юридические услуги',
  Advertising: 'Реклама',
  Services: 'Сфера услуг',
  'Self-employed': 'Самозанятость',
  Other: 'Другое'
}

export const choices = {
  'Cash loans': 'Кредит с фиксированной суммой',
  'Revolving loans': 'Кредитная карта или кредит с возобновляемым лимитом'
}

const yesNo = {true: 'Да', false: 'Нет'}
export const options = {
  income_type: incomeTypes,
  occupation_type: occupations,
  organization_type: organizations,
  own_car: yesNo,
  own_realty: yesNo,
  name_contract_type: choices
}
