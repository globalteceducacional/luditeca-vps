import { Col, Row } from 'reactstrap';
import WorkflowStatusSelect from '../../argon/WorkflowStatusSelect';
import { LuditecaInput } from '../../argon/luditeca';
import BookCatalogPickers from './BookCatalogPickers';
import BookCoverUploadField from './BookCoverUploadField';

/** Faixas fixas: permitem filtrar por idade na app. Valores antigos em texto livre continuam visíveis. */
export const AGE_RANGES = ['0–3 anos', '4–6 anos', '7–9 anos', '10–12 anos', '13+ anos'];

export default function BookCreateMetadata({
  form,
  onChange,
  authors = [],
  categories = [],
  onAuthorCreated,
  onCategoryCreated,
  onCoverUpload,
  uploadingCover,
  loadingAuthors = false,
  loadingCategories = false,
  showAgeRange = true,
  showWorkflow = true,
  allowQuickCreate = true,
}) {
  const set = (key, value) => onChange({ [key]: value });

  return (
    <Row>
      <Col lg="7">
        <LuditecaInput label="Título" required value={form.title} onChange={(e) => set('title', e.target.value)} />
        <LuditecaInput
          label="Descrição"
          type="textarea"
          rows={3}
          value={form.description}
          onChange={(e) => set('description', e.target.value)}
        />
        {showAgeRange ? (
          <LuditecaInput
            label="Faixa etária"
            type="select"
            value={form.age_range || ''}
            onChange={(e) => set('age_range', e.target.value)}
          >
            <option value="">—</option>
            {AGE_RANGES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            {form.age_range && !AGE_RANGES.includes(form.age_range) ? (
              <option value={form.age_range}>{form.age_range}</option>
            ) : null}
          </LuditecaInput>
        ) : null}

        <BookCatalogPickers
          authorId={form.author_id}
          categoryId={form.category_id}
          onAuthorIdChange={(v) => set('author_id', v)}
          onCategoryIdChange={(v) => set('category_id', v)}
          authors={authors}
          categories={categories}
          onAuthorCreated={onAuthorCreated}
          onCategoryCreated={onCategoryCreated}
          loadingAuthors={loadingAuthors}
          loadingCategories={loadingCategories}
          disabled={uploadingCover}
          allowQuickCreate={allowQuickCreate}
        />

        {showWorkflow ? (
          <div className="form-group">
            <label className="form-control-label">Status</label>
            <WorkflowStatusSelect
              value={form.workflow_status}
              onChange={(v) => set('workflow_status', v)}
              disabled={uploadingCover}
            />
          </div>
        ) : null}
      </Col>
      <Col lg="5">
        <BookCoverUploadField
          coverUrl={form.cover_image}
          onUpload={onCoverUpload}
          uploading={uploadingCover}
          disabled={uploadingCover}
        />
      </Col>
    </Row>
  );
}
