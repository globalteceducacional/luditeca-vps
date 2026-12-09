import CatalogEntityList from '../../components/catalog/CatalogEntityList';
import { createCategory, deleteCategory, getCategories, updateCategory } from '../../lib/categories';

const CATEGORIES_CONFIG = {
  title: 'Categorias',
  singular: 'categoria',
  singularCap: 'Categoria',
  article: 'a',
  newLabel: 'Nova categoria',
  bucket: 'categories',
  imageKey: 'image_url',
  imageLabel: 'Imagem',
  filterParam: 'category_id',
  list: getCategories,
  create: createCategory,
  update: updateCategory,
  remove: deleteCategory,
};

export default function Categories() {
  return <CatalogEntityList config={CATEGORIES_CONFIG} />;
}
