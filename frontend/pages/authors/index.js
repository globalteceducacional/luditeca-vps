import CatalogEntityList from '../../components/catalog/CatalogEntityList';
import { createAuthor, deleteAuthor, getAuthors, updateAuthor } from '../../lib/authors';

const AUTHORS_CONFIG = {
  title: 'Autores',
  singular: 'autor',
  singularCap: 'Autor',
  article: 'o',
  newLabel: 'Novo autor',
  bucket: 'autores',
  imageKey: 'photo_url',
  imageLabel: 'Foto',
  textKey: 'bio',
  textLabel: 'Biografia',
  filterParam: 'author_id',
  list: getAuthors,
  create: createAuthor,
  update: updateAuthor,
  remove: deleteAuthor,
};

export default function Authors() {
  return <CatalogEntityList config={AUTHORS_CONFIG} />;
}
