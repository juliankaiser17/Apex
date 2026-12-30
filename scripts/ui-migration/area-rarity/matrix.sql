with cars(make, model, years) as (values
  ('Ferrari','F40','1987-1992'), ('Honda','Civic','2016-2021'), ('Honda','Civic Type R','2017-2021'),
  ('Porsche','911 Carrera','2019-2024'), ('Porsche','911 GT3 RS','2022-2024'), ('Ferrari','Roma','2020-2024'),
  ('Lamborghini','Aventador','2011-2022'), ('BMW','3 Series','2019-2024'), ('Ford','Mustang GT','2018-2023'),
  ('Maruti Suzuki','Swift','2018-2024'), ('Toyota','Fortuner','2016-2024'), ('Tesla','Model 3','2018-2024'),
  ('Ferrari','288 GTO','1984-1987'), ('Dodge','Challenger','2015-2023')),
areas(a) as (values ('in'),('us'),('gb'),('hk'))
select c.make||' '||c.model as car,
       public.derive_authoritative_rarity(c.make,c.model,'2020',0.95) as catalogue_rule,
       public.apex_outside_rarity(c.make,c.model,c.years) as outside_world,
       string_agg(a.a||'='||(public.apex_area_rarity(
            case when public.derive_authoritative_rarity(c.make,c.model,'2020',0.95) <> 'common' then public.derive_authoritative_rarity(c.make,c.model,'2020',0.95)
                 else public.apex_outside_rarity(c.make,c.model,c.years) end, c.make, c.model, a.a)->>'tier'), '  ' order by a.a) as by_area
from cars c cross join areas a group by 1,2,3 order by 1;
