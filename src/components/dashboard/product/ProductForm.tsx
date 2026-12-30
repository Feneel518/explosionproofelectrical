"use client";

import * as React from "react";
import { useRouter } from "nextjs-toploader/app";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import FormLayout from "../global/FormLayout";
import { FileUpload } from "../global/FileUpload";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import LoadingButton from "../global/LoadingButton";
import {
  ProductSchema,
  ProductSchemaRequest,
} from "@/lib/validators/dashboard/products/ProductValidator";
import { ZONES } from "@/lib/constants/zones";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { normalizeSlug } from "@/lib/helpers/globalHelpers/normalizeSlug";
import { createProductAction } from "@/lib/actions/dashboard/products/CreateProduct";
import { updateProductAction } from "@/lib/actions/dashboard/products/updateProductAction";
import SimilarProductNames from "./SimilarProductNames";

function productSlugFromName(name: string) {
  return normalizeSlug(name).replace(/^-|-$/g, "");
}

export default function ProductForm({
  mode,
  initial,
  categories,
}: {
  mode: "create" | "edit";
  customerId?: string;
  initial?: Partial<ProductSchemaRequest>;
  categories: { id: string; name: string }[];
}) {
  const firstInputRef = React.useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [pending, start] = React.useTransition();

  const [error, setError] = React.useState<string | null>(null);
  const initialName = initial?.name ?? "FLP/WP ";

  const form = useForm<ProductSchemaRequest>({
    resolver: zodResolver(ProductSchema),
    defaultValues: {
      id: initial?.id ?? undefined,
      name: initialName,
      slug: mode === "create" ? productSlugFromName(initialName) : initial?.slug ?? "",
      zones: initial?.zones ?? [],
      status: initial?.status ?? "ACTIVE",
      flpType: initial?.flpType ?? "",
      protection: initial?.protection ?? "",
      gasGroup: initial?.gasGroup ?? "",
      certificationMarking: initial?.certificationMarking ?? "",
      certificationReference: initial?.certificationReference ?? "",
      certificationVerified: initial?.certificationVerified ?? false,
      material: initial?.material ?? "Cast Aluminum Alloy LM-6",
      finish: initial?.finish ?? "Powder Coated RAL-7032",
      hardware: initial?.hardware ?? "SS 304",
      hsnCode: initial?.hsnCode ?? "",
      categoryId: initial?.categoryId ?? "",
      longDesc: initial?.longDesc ?? "",
      shortDesc: initial?.shortDesc ?? "",
      images: initial?.images ?? [],
      drawings: initial?.drawings ?? [],
    },
  });

  const [productName, categoryId] = useWatch({
    control: form.control,
    name: ["name", "categoryId"],
  });

  React.useEffect(() => {
    const el = firstInputRef.current;
    if (!el) return;

    el.focus();
    const length = el.value.length;
    el.setSelectionRange(length, length); // cursor at end
  }, []);
  const onSubmit = (values: ProductSchemaRequest) => {
    setError(null);

    start(async () => {
      const res =
        mode === "create"
          ? await createProductAction(values)
          : await updateProductAction(values);

      if (!res.ok) {
        setError(res.message);
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      router.push("/dashboard/products");
      router.refresh();
    });
  };

  return (
    <FormLayout
      title={mode === "create" ? "New Product" : "Edit Product"}
      description={
        mode === "create"
          ? "Submit a new product for owner approval. It becomes available only after approval."
          : "Submit product changes for owner approval. The current product stays unchanged until approval."
      }
      footer={
        <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.back()}
            disabled={pending}>
            Cancel
          </Button>

          <Button
            type="submit"
            form="product-form"
            disabled={pending}>
            {pending ? (
              <LoadingButton></LoadingButton>
            ) : mode === "create" ? (
              "Submit for approval"
            ) : (
              "Submit changes for approval"
            )}
          </Button>
        </div>
      }>
      {error ? (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <Form {...form}>
        <form
          id="product-form"
          onSubmit={form.handleSubmit(onSubmit, () => {
            setError(null);
            toast.error("Check the highlighted fields and try again.");
          })}
          className="space-y-5">
          {/* SECTION: Company */}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 ">
            {/* NAME */}
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem className="lg:col-span-2 xl:col-span-3">
                  <FormLabel>Product Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="FLP/WP Well Glass"
                      {...field}
                      ref={(input) => {
                        firstInputRef.current = input;
                        field.ref(input);
                      }}
                      onChange={(event) => {
                        field.onChange(event);
                        if (mode === "create") {
                          form.setValue("slug", productSlugFromName(event.target.value), {
                            shouldValidate: form.formState.isSubmitted,
                          });
                        }
                      }}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* SLUG */}
            <FormField
              control={form.control}
              name="slug"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Slug</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="flp-wp-well-glass"
                      {...field}
                      readOnly
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* TECHNICAL FIELDS GRID */}

            {mode === "create" ? (
              <div className="col-span-full">
                <SimilarProductNames name={productName} categoryId={categoryId} />
              </div>
            ) : null}

            {([
              { name: "certificationMarking", label: "Exact approved Ex marking", placeholder: "Copy the full marking from the certificate" },
              { name: "certificationReference", label: "Certificate reference and revision", placeholder: "Certificate number, revision and document reference" },
              {
                name: "flpType",
                label: "Flameproof Type",
                placeholder: "Flameproof as per IEC:60079-1:2014",
              },
              {
                name: "protection",
                label: "Protection",
                placeholder: "IP-66 as per IS/IEC:60079-1",
              },
              {
                name: "gasGroup",
                label: "Gas Group",
                placeholder: "IIA, IIB & IIC as per IS/IEC:60079-1",
              },
              {
                name: "material",
                label: "Material",
                placeholder: "Cast Aluminum Alloy LM-6",
              },
              {
                name: "finish",
                label: "Finish",
                placeholder: "Powder Coated RAL-7032",
              },
              {
                name: "hardware",
                label: "Hardware",
                placeholder: "SS 304",
              },
              {
                name: "hsnCode",
                label: "HSN Code",
                placeholder: "85372000",
              },
            ] as const).map((item) => (
              <FormField
                key={item.name}
                control={form.control}
                name={item.name}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{item.label}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} placeholder={item.placeholder} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}

            {/* CATEGORY */}
            <FormField
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    value={field.value}>
                    <FormControl>
                      <SelectTrigger className="w-full" ref={field.ref} onBlur={field.onBlur}>
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {categories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField control={form.control} name="certificationVerified" render={({ field }) => <FormItem><div className="flex items-start gap-3"><FormControl><Checkbox checked={field.value ?? false} onCheckedChange={value => field.onChange(value === true)} /></FormControl><FormLabel>Marking and selected zones match the referenced certificate</FormLabel></div><FormDescription>The owner reviews this declaration before it is published. Leave unverified if the certificate has not been checked.</FormDescription><FormMessage /></FormItem>} />
            {/* ZONES */}
            <FormField
              control={form.control}
              name="zones"
              render={() => (
                <FormItem>
                  <FormLabel>Zones</FormLabel>
                  <FormDescription>Select only certificate-supported zones. Leave blank for non-FLP products. Zone 0 requires a documented Ga / Ex da marking.</FormDescription>
                  <div className="flex gap-6">
                    {ZONES.map((zone) => (
                      <FormField
                        key={zone}
                        control={form.control}
                        name="zones"
                        render={({ field }) => {
                          return (
                            <FormItem
                              key={zone}
                              className="flex items-center gap-2 space-y-0">
                              <FormControl>
                                <Checkbox
                                  checked={field.value?.includes(zone)}
                                  onCheckedChange={(checked) => {
                                    return checked
                                      ? field.onChange([...field.value, zone])
                                      : field.onChange(
                                          field.value?.filter(
                                            (value) => value !== zone,
                                          ),
                                        );
                                  }}
                                />
                              </FormControl>
                              <FormLabel className="text-sm font-normal">
                                {zone}
                              </FormLabel>
                            </FormItem>
                          );
                        }}
                      />
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* STATUS */}
            <FormField
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Status</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="ACTIVE">ACTIVE</SelectItem>
                      <SelectItem value="INACTIVE">INACTIVE</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            {/* DESCRIPTIONS */}
            <FormField
              control={form.control}
              name="shortDesc"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Short Description</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={3}
                      {...field}
                      value={field.value!}
                      placeholder="Description to show on product details page."
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="longDesc"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Long Description</FormLabel>
                  <FormControl>
                    <Textarea
                      rows={6}
                      {...field}
                      value={field.value!}
                      placeholder="Description to show on product details page."
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="space-y-4 border-t pt-5">
            <div className="space-y-1">
              <h2 className="text-sm font-medium">Photos and drawings to choose from</h2>
              <p className="text-sm text-muted-foreground">
                For products made in many arrangements, such as panels. Add them here once, without a variant for each, then pick the right ones on each quotation or order.
              </p>
            </div>
            <div className="grid gap-8 md:grid-cols-2">
              {([
                { name: "images", endpoint: "productImage", kind: "IMAGE", label: "Photos", hint: "Name each one, e.g. 4 feeder with ammeter." },
                { name: "drawings", endpoint: "productDrawing", kind: "DRAWING", label: "Drawings", hint: "PDF or image. Name each one so it is easy to find." },
              ] as const).map((item) => (
                <FormField
                  key={item.name}
                  control={form.control}
                  name={item.name}
                  render={({ field }) => (
                    <FormItem>
                      <FileUpload
                        endpoint={item.endpoint}
                        kind={item.kind}
                        value={field.value ?? []}
                        onChange={field.onChange}
                        label={item.label}
                        hint={item.hint}
                        editPhotos
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
              ))}
            </div>
          </div>

          {/* Optional: hidden submit button for Enter key */}
          <button type="submit" className="hidden" />
        </form>
      </Form>
    </FormLayout>
  );
}
