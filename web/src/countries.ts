import { collator } from './format'
import { msg } from './i18n'
import { tr } from './i18n/tr'

/** Verideki İngilizce ülke adlarının Türkçesi. Aynı yazılanlar listede yoktur. */
const TURKISH: Record<string, string> = {
  Albania: 'Arnavutluk', Algeria: 'Cezayir', Argentina: 'Arjantin', Armenia: 'Ermenistan', Australia: 'Avustralya',
  Austria: 'Avusturya', Azerbaijan: 'Azerbaycan', Belgium: 'Belçika', Bolivia: 'Bolivya',
  'Bosnia-Herzegovina': 'Bosna Hersek', Brazil: 'Brezilya', Bulgaria: 'Bulgaristan', Cameroon: 'Kamerun', Canada: 'Kanada',
  'Cape Verde': 'Yeşil Burun Adaları', 'Central African Republic': 'Orta Afrika Cumhuriyeti', Chile: 'Şili', Colombia: 'Kolombiya',
  Congo: 'Kongo', 'Congo DR': 'Demokratik Kongo Cumhuriyeti', 'Costa Rica': 'Kosta Rika', Croatia: 'Hırvatistan', Cyprus: 'Kıbrıs',
  Czechia: 'Çekya', Denmark: 'Danimarka', 'Dominican Republic': 'Dominik Cumhuriyeti', Ecuador: 'Ekvador', Egypt: 'Mısır',
  England: 'İngiltere', 'Equatorial Guinea': 'Ekvator Ginesi', Estonia: 'Estonya', 'Faroe Islands': 'Faroe Adaları',
  Finland: 'Finlandiya', France: 'Fransa', Gambia: 'Gambiya', Georgia: 'Gürcistan', Germany: 'Almanya', Ghana: 'Gana',
  Greece: 'Yunanistan', Guinea: 'Gine', 'Guinea-Bissau': 'Gine-Bissau', Hungary: 'Macaristan', Iceland: 'İzlanda',
  Indonesia: 'Endonezya', Iran: 'İran', Iraq: 'Irak', Israel: 'İsrail', Italy: 'İtalya', 'Ivory Coast': 'Fildişi Sahili',
  Jamaica: 'Jamaika', Japan: 'Japonya', Jordan: 'Ürdün', Kosovo: 'Kosova', Latvia: 'Letonya', Lebanon: 'Lübnan',
  Liberia: 'Liberya', Lithuania: 'Litvanya', Luxembourg: 'Lüksemburg', Madagascar: 'Madagaskar', Malaysia: 'Malezya',
  Martinique: 'Martinik', Mauritania: 'Moritanya', Mexico: 'Meksika', Montenegro: 'Karadağ', Morocco: 'Fas',
  Mozambique: 'Mozambik', Netherlands: 'Hollanda', 'New Zealand': 'Yeni Zelanda', Niger: 'Nijer', Nigeria: 'Nijerya',
  'North Macedonia': 'Kuzey Makedonya', 'Northern Ireland': 'Kuzey İrlanda', Norway: 'Norveç', Oman: 'Umman',
  Philippines: 'Filipinler', Poland: 'Polonya', Portugal: 'Portekiz', 'Puerto Rico': 'Porto Riko', 'Republic of Ireland': 'İrlanda',
  Romania: 'Romanya', Russia: 'Rusya', 'Saudi Arabia': 'Suudi Arabistan', Scotland: 'İskoçya', Serbia: 'Sırbistan',
  Slovakia: 'Slovakya', Slovenia: 'Slovenya', 'South Africa': 'Güney Afrika', 'South Korea': 'Güney Kore', Spain: 'İspanya',
  Suriname: 'Surinam', Sweden: 'İsveç', Switzerland: 'İsviçre', Syria: 'Suriye', Tanzania: 'Tanzanya', Thailand: 'Tayland',
  Tunisia: 'Tunus', Ukraine: 'Ukrayna', 'United Arab Emirates': 'Birleşik Arap Emirlikleri', 'United States': 'ABD',
  Uzbekistan: 'Özbekistan', Wales: 'Galler', Zambia: 'Zambiya', Zimbabwe: 'Zimbabve',
}

export const countryName = (name: string) => (msg === tr && TURKISH[name]) || name
export const byCountryName = (a: string, b: string) => collator.compare(countryName(a), countryName(b))
