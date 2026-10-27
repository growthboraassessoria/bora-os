-- Grupos de WhatsApp dos 27 estados (planilha do Alex, 27/10/2026). Substitui a 0015, que tinha só os 19 sem praça:
-- entram SP, MG, RJ, ES, SC, RN, PE e DF. A página de obrigado e a página da cidade mostram o grupo do estado.
update public.states s set whatsapp_url = v.url
from (values
  ('AC', 'https://chat.whatsapp.com/HPPOhjkHwcY9VmJunjQI1X'),
  ('AP', 'https://chat.whatsapp.com/LxTsGdQgM0y88HtgpN7ycv'),
  ('AM', 'https://chat.whatsapp.com/GZtwmYs4euyBDEarOqKTto'),
  ('PA', 'https://chat.whatsapp.com/EA4tv8dK6uv8y6zz28Tr7y'),
  ('RO', 'https://chat.whatsapp.com/LPkbw8aRQn2AVTXbW1inps'),
  ('RR', 'https://chat.whatsapp.com/FVYG7UUDZWI2gFN3OI0XTQ'),
  ('TO', 'https://chat.whatsapp.com/LE7lCc7QOBV8IOeM1Ibajc'),
  ('AL', 'https://chat.whatsapp.com/FWr5fVKHC4DAz71MsuAvfs'),
  ('BA', 'https://chat.whatsapp.com/GjIUALCBNwM5fyRELLxyi8'),
  ('CE', 'https://chat.whatsapp.com/LXiOc0R4ACIAsrYdmryqaq'),
  ('MA', 'https://chat.whatsapp.com/C859UTG9YGiGv2XW1cnGOb'),
  ('PB', 'https://chat.whatsapp.com/K760VehMYPZ7k7cLJNxcNv'),
  ('PE', 'https://chat.whatsapp.com/EP4tM9L7KVs0PoKgP2tYs8'),
  ('PI', 'https://chat.whatsapp.com/GKMZlPqYhyc1AqesRlo75B'),
  ('RN', 'https://chat.whatsapp.com/DJ5k5sXIiYi0MVqDmnUVtc'),
  ('SE', 'https://chat.whatsapp.com/KKM0yuWBe6K53ZTVUMQXUz'),
  ('DF', 'https://chat.whatsapp.com/Egm1T2NBlLRLomB02WR7ef'),
  ('GO', 'https://chat.whatsapp.com/LZJ3Jn0XuZg1CBChcRlWfU'),
  ('MT', 'https://chat.whatsapp.com/HVlnWyZB6aREbW36CRebAP'),
  ('MS', 'https://chat.whatsapp.com/FxanPRUwQTHJz2INS0imOs'),
  ('ES', 'https://chat.whatsapp.com/GIl0NkmUz59EnfAEtYcgMN'),
  ('MG', 'https://chat.whatsapp.com/HCAot777U00LheK0XP8ioN'),
  ('RJ', 'https://chat.whatsapp.com/LpTtqQ7nR9jIbpSmedQ0u0'),
  ('SP', 'https://chat.whatsapp.com/BJo8UbzTbUpJS4PLih7TbU'),
  ('PR', 'https://chat.whatsapp.com/J4LglPp7yu4D3HX5TNnfI6'),
  ('RS', 'https://chat.whatsapp.com/DTVDYc98oWZ7JQAVsIJOwx'),
  ('SC', 'https://chat.whatsapp.com/DtFqM3toSmf6wLv1xaK05K')
) as v(uf, url)
where s.uf = v.uf;
