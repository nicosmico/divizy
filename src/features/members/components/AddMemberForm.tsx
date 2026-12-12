import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { toast } from 'sonner';

import { FormField } from '@/components/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  addMember,
  MAX_MEMBER_NAME_LENGTH,
  validateMemberName,
  type Group,
} from '@/domain';
import {
  isInfrastructureError,
  useGroupOperation,
  useNeedsConnection,
  useServices,
  useViewer,
} from '@/features/groups/data';

/** `?agregarme=1`: came from «No estoy en la lista, agregarme» (ADR 0015). */
export const ADD_ME_PARAM = 'agregarme';

export function AddMemberForm({ group }: { group: Group }) {
  const { newId } = useServices();
  const { choose } = useViewer();
  const [searchParams, setSearchParams] = useSearchParams();
  const addingMe = searchParams.get(ADD_ME_PARAM) === '1';
  // The member just added for "agregarme": becomes the Viewer once the group
  // shows it (a Shared group's snapshot can arrive after the write resolves).
  const [pendingViewer, setPendingViewer] = useState<string | null>(null);
  const operation = useGroupOperation(group.id);
  const needsConnection = useNeedsConnection();
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<{ name: string }>({ defaultValues: { name: '' } });
  const draftName = useWatch({ control, name: 'name' });

  useEffect(() => {
    if (addingMe) setFocus('name');
  }, [addingMe, setFocus]);

  useEffect(() => {
    if (!pendingViewer) return;
    if (!group.members.some((m) => m.id === pendingViewer)) return;
    void choose(pendingViewer).finally(() => setPendingViewer(null));
  }, [pendingViewer, group.members, choose]);

  const onSubmit = handleSubmit(async ({ name }) => {
    const id = newId();
    const result = await operation.run((g) => addMember(g, { id, name }));
    if (result.ok) {
      toast.success('Miembro agregado');
      if (addingMe) {
        setPendingViewer(id);
        setSearchParams(
          (params) => {
            params.delete(ADD_ME_PARAM);
            return params;
          },
          { replace: true }
        );
      }
      reset();
      setFocus('name');
    } else if (!isInfrastructureError(result.error)) {
      setError('name', { message: result.error.message });
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormField
        label='Nombre'
        error={errors.name?.message}
        counter={{ length: draftName.length, max: MAX_MEMBER_NAME_LENGTH }}
      >
        {(control) => (
          <div className='flex gap-2'>
            <Input
              {...control}
              placeholder='Nombre'
              autoComplete='off'
              {...register('name', {
                validate: (value) => {
                  const result = validateMemberName(group, value);
                  return result.ok || result.error.message;
                },
              })}
            />
            <Button
              type='submit'
              variant='secondary'
              disabled={operation.isPending || needsConnection}
              className='shrink-0'
            >
              <Plus /> Agregar
            </Button>
          </div>
        )}
      </FormField>
    </form>
  );
}
