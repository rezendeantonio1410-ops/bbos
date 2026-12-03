-- Cidades pela lista oficial do IBGE: daqui em diante a cidade é escolhida
-- numa lista (estado -> cidade). Esta correção arruma o que já foi digitado
-- de jeitos diferentes, trocando pelo nome oficial. Só muda o texto da
-- cidade; nada é apagado. Pode rodar mais de uma vez sem efeito extra.

UPDATE "Customer" SET city = 'Londrina', "updatedAt" = NOW()
 WHERE state = 'PR' AND city IN ('LONDRINA', 'londrina', 'londrins');

UPDATE "Prospect" SET city = fix.official, "updatedAt" = NOW()
  FROM (VALUES
    ('londrina', 'Londrina'), ('LONDRINA', 'Londrina'), ('londrins', 'Londrina'),
    ('cambe', 'Cambé'), ('CAMBE', 'Cambé'),
    ('rolandia', 'Rolândia'), ('ROLANDIA', 'Rolândia')
  ) AS fix(typed, official)
 WHERE "Prospect".state = 'PR' AND "Prospect".city = fix.typed;

-- Um pré-cadastro importado com as colunas trocadas: o nome do lugar ficou
-- na cidade, o telefone no endereço e a observação no bairro. Volta cada
-- dado para o campo certo; a cidade fica vazia para ser escolhida na lista.
UPDATE "Prospect"
   SET "contactName" = COALESCE(NULLIF("contactName", ''), name),
       name = btrim(split_part(city, ' - ', 1)),
       phone = COALESCE(NULLIF(phone, ''), regexp_replace(address, '[^0-9]', '', 'g')),
       notes = NULLIF(concat_ws(' · ', NULLIF(notes, ''), NULLIF(district, ''), NULLIF(btrim(split_part(city, ' - ', 2)), '')), ''),
       address = NULL,
       district = NULL,
       city = NULL,
       "updatedAt" = NOW()
 WHERE id = '376b38c1-cf2c-41d2-84fd-a13bb8824bf5'
   AND city LIKE '% - %'
   AND address ~ '^[0-9 ()+-]+$';
